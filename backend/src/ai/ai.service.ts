// AI 代理服务：转发到 DeepSeek（OpenAI 兼容协议）
// key 只在服务端，前端永远接触不到
import 'dotenv/config'

const BASE_URL = process.env.DEEPSEEK_BASE_URL ?? 'https://api.deepseek.com'
const MODEL = process.env.DEEPSEEK_MODEL ?? 'deepseek-chat'
const API_KEY = process.env.DEEPSEEK_API_KEY ?? ''

type Msg = { role: 'system' | 'user' | 'assistant'; content: string }

// 通用 chat 调用；jsonMode 强制 JSON 输出
async function chat(messages: Msg[], { jsonMode = false }: { jsonMode?: boolean } = {}) {
  if (!API_KEY) throw new Error('AI_NOT_CONFIGURED')

  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), 30000)

  try {
    const res = await fetch(`${BASE_URL}/chat/completions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${API_KEY}`,
      },
      body: JSON.stringify({
        model: MODEL,
        messages,
        temperature: 0,
        response_format: jsonMode ? { type: 'json_object' } : undefined,
        max_tokens: 1200,
      }),
      signal: controller.signal,
    })
    if (!res.ok) {
      const text = await res.text()
      throw new Error(`AI_UPSTREAM_${res.status}:${text.slice(0, 120)}`)
    }
    const data = (await res.json()) as { choices?: Array<{ message?: { content?: string } }> }
    return data.choices?.[0]?.message?.content ?? ''
  } finally {
    clearTimeout(timer)
  }
}

// 提取并解析 JSON（容忍模型偶尔包在 markdown fence 里）
function parseJson(raw: string): unknown {
  const trimmed = raw.trim()
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/)
  const target = fenced ? fenced[1] : trimmed
  try {
    return JSON.parse(target)
  } catch {
    // 退化：切出第一个 {...} 或 [...] 再试
    const obj = target.match(/[\[{][\s\S]*[\]]/)
    if (obj) return JSON.parse(obj[0])
    throw new Error('AI_INVALID_JSON')
  }
}

// DeepSeek 的 json_object 返回不稳定：可能是裸任务数组、包在对象里的数组、
// 或单个任务对象。统一规整为「任务对象数组」
function normalizeTaskArray(data: unknown): unknown[] {
  if (Array.isArray(data)) return data
  if (data && typeof data === 'object') {
    const obj = data as Record<string, unknown>
    // 规则 1：对象本身就是一个任务（具备 task_name/estimated_minutes/name 任一）
    if ('task_name' in obj || 'name' in obj) return [obj]
    // 规则 2：递归找第一个数组
    for (const v of Object.values(obj)) {
      const found = normalizeTaskArray(v)
      if (found.length > 0) return found
    }
  }
  return []
}

const TODAY = new Date().toISOString().slice(0, 10)
export const aiService = {
  async nextAction(taskName: string, context: string, minutes: number) {
    const raw = await chat([
      { role: 'system', content: '你是温和务实的行动规划助手。将用户任务与目前进度变成一个现在就能做的小步骤。只输出 JSON 对象 {"action":"具体动作","criterion":"本次可观察的完成标准","minutes":5到60的整数}。不要假设用户已经完成什么，不要输出医疗建议。动作以动词开头，避免空泛措辞；尊重用户选定的时长。' },
      { role: 'user', content: JSON.stringify({ taskName, context, availableMinutes: minutes }) },
    ], { jsonMode: true })
    const value = parseJson(raw) as Record<string, unknown>
    const action = typeof value?.action === 'string' ? value.action.trim().slice(0, 300) : ''
    const criterion = typeof value?.criterion === 'string' ? value.criterion.trim().slice(0, 300) : ''
    const suggested = Number(value?.minutes)
    if (!action || !criterion || !Number.isFinite(suggested)) throw new Error('INVALID_AI_RESULT')
    return { action, criterion, minutes: Math.max(5, Math.min(60, Math.round(suggested))) }
  },
  parseTasks(text: string) {
    return (async () => {
      const raw = await chat(
        [
          {
            role: 'system',
            content:
              '你是专注计划助手。把用户输入的待办文本解析为任务数组，仅输出 JSON，格式：' +
              '[{"task_name":"", "due_date":"YYYY-MM-DD或null", "estimated_minutes":数字或null, "priority":"high/medium/low", "category":"string或null"}]。' +
              `今天是 ${TODAY}。` +
              '自然语言日期（如下周三/后天）根据今天换算成具体日期（年份必须是实际年份）；时长（如两小时/一个半钟头）换算成分钟。信息缺失的字段填 null。',
          },
          { role: 'user', content: text },
        ],
        { jsonMode: true },
      )
      const parsed = parseJson(raw)
      const out = normalizeTaskArray(parsed)
      return out
    })()
  },

  breakdownTask(taskName: string, totalMinutes: number) {
    return (async () => {
      const raw = await chat(
        [
          {
            role: 'system',
            content:
              '你是时间管理专家。把一个大任务拆解成若干具体可执行的专注块子任务，仅输出 JSON 数组：' +
              '[{"name":"具体动作","minutes":分钟数}]。' +
              '要求：每个子任务 15-50 分钟（一个番茄钟），按执行顺序排列，名称用动宾结构（如"梳理大纲""改写引言"）。' +
              `总时长尽量接近 ${totalMinutes} 分钟。若总时长不足 30 分钟则只给 1 步。`,
          },
          { role: 'user', content: taskName },
        ],
        { jsonMode: true },
      )
      return this.normalizeBreakdown(normalizeTaskArray(parseJson(raw)), totalMinutes)
    })()
  },

  // 规整拆解结果：钳制分钟数、过滤非法项
  normalizeBreakdown(data: unknown[], totalMinutes: number): Array<{ name: string; minutes: number }> {
    const out: Array<{ name: string; minutes: number }> = []
    for (const it of data) {
      const item = (it ?? {}) as { name?: unknown; minutes?: unknown }
      const name = typeof item.name === 'string' ? item.name.trim() : ''
      const minutes = Number(item.minutes)
      if (!name) continue
      out.push({ name, minutes: Math.min(60, Math.max(5, Math.round(minutes))) })
      if (out.length >= 8) break
    }
    return out.length > 0 ? out : [{ name: '专注完成', minutes: Math.min(60, Math.max(5, totalMinutes)) }]
  },
}
