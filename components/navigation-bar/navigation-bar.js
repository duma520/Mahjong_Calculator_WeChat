Component({
  options: {
    multipleSlots: true // 在组件定义时的选项中启用多slot支持
  },
  /**
   * 组件的属性列表
   */
  properties: {
    extClass: {
      type: String,
      value: ''
    },
    title: {
      type: String,
      value: ''
    },
    background: {
      type: String,
      value: ''
    },
    color: {
      type: String,
      value: ''
    },
    back: {
      type: Boolean,
      value: true
    },
    loading: {
      type: Boolean,
      value: false
    },
    homeButton: {
      type: Boolean,
      value: false,
    },
    animated: {
      // 显示隐藏的时候opacity动画效果
      type: Boolean,
      value: true
    },
    show: {
      // 显示隐藏导航，隐藏的时候navigation-bar的高度占位还在
      type: Boolean,
      value: true,
      observer: '_showChange'
    },
    // back为true的时候，返回的页面深度
    delta: {
      type: Number,
      value: 1
    },
    // 紧凑模式：用更矮的标题栏（横屏用），仍然保证盖住右上角胶囊 / 挖孔
    compact: {
      type: Boolean,
      value: false,
      observer: '_compactChange'
    },
  },
  /**
   * 组件的初始数据
   */
  data: {
    displayStyle: ''
  },
  lifetimes: {
    attached() {
      this._layout()
    },
  },
  /**
   * 组件的方法列表
   */
  methods: {
    // 计算状态栏偏移与自身高度：不依赖 env(safe-area-inset-top)，
    // 避免部分机型上高度塌陷、被右上角胶囊／挖孔压住
    _layout() {
      const rect = wx.getMenuButtonBoundingClientRect()
      const platform = (wx.getDeviceInfo() || wx.getSystemInfoSync()).platform
      const isAndroid = platform === 'android'
      const win = wx.getWindowInfo ? wx.getWindowInfo() : wx.getSystemInfoSync()
      const windowWidth = win.windowWidth || 375
      // 状态栏高度：优先 statusBarHeight，退回 safeArea.top，再退回 20px
      const statusBarTop = win.statusBarHeight || (win.safeArea && win.safeArea.top) || 20
      // 横屏（compact）：内容区高 27px，比原来的 40px 少 1/3
      // 竖屏：iOS 44 → 22px / 安卓 48 → 24px，各减一半
      const barHeight = this.data.compact ? 27 : (isAndroid ? 24 : 22)
      this.setData({
        ios: !isAndroid,
        innerPaddingRight: `padding-right: ${windowWidth - rect.left}px`,
        leftWidth: `width: ${windowWidth - rect.left}px`,
        barStyle: `height: ${barHeight + statusBarTop}px; padding-top: ${statusBarTop}px;`
      })
    },

    _compactChange() {
      this._layout()
    },

    _showChange(show) {
      const animated = this.data.animated
      let displayStyle = ''
      if (animated) {
        displayStyle = `opacity: ${show ? '1' : '0'
          };transition:opacity 0.5s;`
      } else {
        displayStyle = `display: ${show ? '' : 'none'}`
      }
      this.setData({
        displayStyle
      })
    },
    back() {
      const data = this.data
      if (data.delta) {
        wx.navigateBack({
          delta: data.delta
        })
      }
      this.triggerEvent('back', { delta: data.delta }, {})
    }
  },
})
