package expo.modules.focusguard

import android.app.Activity
import android.content.Intent
import android.graphics.Color
import android.os.Bundle
import android.view.Gravity
import android.widget.Button
import android.widget.LinearLayout
import android.widget.TextView

/** 被屏蔽应用的前台遮罩页：深绿沉浸背景，引导回到桌面 */
class BlockActivity : Activity() {

  override fun onCreate(savedInstanceState: Bundle?) {
    super.onCreate(savedInstanceState)

    val root = LinearLayout(this).apply {
      orientation = LinearLayout.VERTICAL
      gravity = Gravity.CENTER
      setBackgroundColor(Color.parseColor("#1A3725"))
      setPadding(48, 48, 48, 48)
    }

    val tree = TextView(this).apply {
      text = "🌲"
      textSize = 72f
      gravity = Gravity.CENTER
    }
    root.addView(tree)

    val title = TextView(this).apply {
      text = getString(R.string.block_title)
      textSize = 26f
      setTextColor(Color.WHITE)
      gravity = Gravity.CENTER
      setPadding(0, 24, 0, 8)
    }
    root.addView(title)

    val subtitle = TextView(this).apply {
      text = getString(R.string.block_subtitle)
      textSize = 14f
      setTextColor(Color.parseColor("#B3D7B7"))
      gravity = Gravity.CENTER
      setPadding(0, 0, 0, 48)
    }
    root.addView(subtitle)

    val back = Button(this).apply {
      text = getString(R.string.block_back)
      textSize = 16f
      setTextColor(Color.WHITE)
      background = GradientDrawableCompat.rounded(Color.parseColor("#4A7C59"), 48f)
      setPadding(0, 24, 0, 24)
    }
    back.setOnClickListener {
      startActivity(
        Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_HOME)
          .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK),
      )
    }
    root.addView(
      back,
      LinearLayout.LayoutParams(
        LinearLayout.LayoutParams.MATCH_PARENT,
        LinearLayout.LayoutParams.WRAP_CONTENT,
      ),
    )

    setContentView(root)
  }

  private object GradientDrawableCompat {
    fun rounded(color: Int, radius: Float): android.graphics.drawable.GradientDrawable {
      val d = android.graphics.drawable.GradientDrawable()
      d.setColor(color)
      d.cornerRadius = radius
      return d
    }
  }
}
