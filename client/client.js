// dsh-skills-manager · 浏览器端单文件插件
window.__ModuleLoader__.load({
  id: 'dsh-skills-manager',
  factory: (require) => {
    const module = { exports: {} }
    const exports = module.exports
    const React = require('react')
    const { useState, useEffect, useCallback, useMemo, useRef } = React
    const h = React.createElement

    const PANEL_ID = 'skills-manager'
    const API = '/dsh-skills/api'

    const api = (req) =>
      fetch(API, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(req),
      })
        .then((res) => res.json())
        .catch((error) => ({ ok: false, error: String((error && error.message) || error) }))

    const CSS = `
.skm-page{display:flex;flex-direction:column;height:100%;min-height:0;font-size:13px;
  color:var(--dsw-alias-label-primary,var(--text,#1f2328));
  background:var(--dsw-alias-bg-base,transparent)}
.skm-page *{box-sizing:border-box}
.skm-head{display:flex;align-items:flex-start;justify-content:space-between;gap:12px;padding:16px 20px 8px}
.skm-title{margin:0;font-size:17px;font-weight:650;letter-spacing:.2px}
.skm-sub{margin:5px 0 0;font-size:12px;color:var(--dsw-alias-label-secondary,var(--text-muted,#57606a))}
.skm-sub code{font-size:11.5px;padding:1px 5px;border-radius:5px;
  background:var(--dsw-alias-bg-layer-1,var(--bg-subtle,#f2f4f7))}
.skm-tools{display:flex;flex-wrap:wrap;gap:8px;align-items:center;padding:4px 20px 10px}
.skm-search{flex:1 1 220px;min-width:150px;height:30px;padding:0 10px;border-radius:8px;font:inherit;
  border:1px solid var(--dsw-alias-border-l1,var(--border,#d0d7de));
  background:var(--dsw-alias-bg-layer-1,var(--bg-subtle,#f6f8fa));
  color:inherit;outline:none}
.skm-search:focus{border-color:var(--dsw-alias-brand-primary,var(--accent,#0969da))}
.skm-chip{border:1px solid var(--dsw-alias-border-l1,var(--border,#d0d7de));background:transparent;
  color:inherit;border-radius:7px;padding:4px 9px;font:inherit;font-size:12px;cursor:pointer;opacity:.72}
.skm-chip:hover{opacity:1;background:var(--dsw-alias-bg-layer-1,var(--bg-subtle,#f6f8fa))}
.skm-chip.on{opacity:1;background:var(--dsw-alias-bg-layer-2,var(--bg-subtle,#eef1f4));
  border-color:var(--dsw-alias-brand-primary,var(--accent,#0969da))}
.skm-btn{height:30px;border-radius:8px;padding:0 12px;font:inherit;cursor:pointer;
  border:1px solid var(--dsw-alias-border-l1,var(--border,#d0d7de));
  background:var(--dsw-alias-bg-layer-1,var(--bg-subtle,#f6f8fa));color:inherit}
.skm-btn:hover{filter:brightness(.98)}
.skm-list{flex:1;min-height:0;overflow:auto;padding:0 20px 18px;display:flex;flex-direction:column;gap:6px}
.skm-row{display:flex;align-items:flex-start;gap:10px;padding:10px 12px;border-radius:10px;cursor:pointer;
  border:1px solid var(--dsw-alias-border-l1,var(--border,#e3e7eb));
  background:var(--dsw-alias-bg-layer-1,var(--bg-subtle,#fbfcfd))}
.skm-row:hover{background:var(--dsw-alias-bg-layer-2,var(--bg-hover,#f2f5f8))}
.skm-row.off{opacity:.62}
.skm-main{flex:1 1 auto;min-width:0}
.skm-line{display:flex;align-items:baseline;gap:8px;flex-wrap:wrap}
.skm-name{font-weight:600;overflow-wrap:anywhere}
.skm-badge{font-size:10.5px;line-height:1.5;padding:0 6px;border-radius:999px;
  border:1px solid var(--dsw-alias-border-l1,var(--border,#d0d7de));
  color:var(--dsw-alias-label-secondary,var(--text-muted,#57606a))}
.skm-badge.ro{border-style:dashed}
.skm-desc{margin:4px 0 0;font-size:12px;line-height:1.5;color:var(--dsw-alias-label-secondary,var(--text-muted,#57606a));
  display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
.skm-side{flex:0 0 auto;display:flex;align-items:center;gap:8px}
.skm-sw{width:74px;height:26px;border-radius:999px;border:1px solid transparent;font:inherit;font-size:11.5px;
  cursor:pointer;transition:background .12s ease,color .12s ease}
.skm-sw.on{background:var(--dsw-alias-brand-primary,var(--accent,#1a7f37));color:#fff}
.skm-sw.off{background:var(--dsw-alias-bg-layer-2,#e8ebef);color:var(--dsw-alias-label-secondary,#57606a);
  border-color:var(--dsw-alias-border-l1,var(--border,#d0d7de))}
.skm-sw:disabled{opacity:.55;cursor:default}
.skm-empty{padding:34px 10px;text-align:center;color:var(--dsw-alias-label-secondary,var(--text-muted,#57606a))}
.skm-err{margin:0 20px 10px;padding:8px 10px;border-radius:8px;font-size:12px;
  background:rgba(207,34,46,.08);color:#cf222e;border:1px solid rgba(207,34,46,.32)}
.skm-foot{padding:0 20px 12px;font-size:11px;color:var(--dsw-alias-label-secondary,var(--text-muted,#57606a));
  display:flex;gap:14px;flex-wrap:wrap}
.skm-modal{position:fixed;inset:0;z-index:9998;background:rgba(0,0,0,.5);display:flex;
  align-items:center;justify-content:center;padding:24px}
.skm-doc{width:min(920px,94vw);height:min(82vh,880px);display:flex;flex-direction:column;border-radius:12px;
  overflow:hidden;background:var(--dsw-alias-bg-base,#fff);
  border:1px solid var(--dsw-alias-border-l1,var(--border,#d0d7de));box-shadow:0 22px 60px rgba(0,0,0,.4)}
.skm-doc-head{display:flex;align-items:center;gap:10px;padding:10px 14px;flex-wrap:wrap;
  border-bottom:1px solid var(--dsw-alias-border-l1,var(--border,#e3e7eb))}
.skm-doc-head strong{font-size:13px;overflow-wrap:anywhere}
.skm-doc-path{flex:1 1 200px;min-width:0;font-size:11px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;
  color:var(--dsw-alias-label-secondary,var(--text-muted,#57606a))}
.skm-doc-body{flex:1;min-height:0;margin:0;padding:14px 16px;overflow:auto;font-size:12.5px;line-height:1.65;
  font-family:ui-monospace,SFMono-Regular,Menlo,monospace;white-space:pre-wrap;word-break:break-word;
  background:var(--dsw-alias-bg-layer-1,#fbfcfd)}
.skm-icon{display:inline-flex;align-items:center;justify-content:center;width:100%;height:100%}
`

    const SOURCE_LABEL = {
      'user-dsh': '用户',
      'user-agents': '用户',
      'project-dsh': '项目',
      'project-agents': '项目',
      bundled: '插件',
      runtime: '运行时',
      custom: '外部包',
    }

    function relTime(ms) {
      if (!ms) return ''
      const diff = Date.now() - ms
      if (diff < 60e3) return '刚刚'
      if (diff < 3600e3) return `${Math.round(diff / 60e3)} 分钟前`
      if (diff < 86400e3) return `${Math.round(diff / 3600e3)} 小时前`
      return `${Math.round(diff / 86400e3)} 天前`
    }

    function Badge({ children, dashed }) {
      return h('span', { className: dashed ? 'skm-badge ro' : 'skm-badge' }, children)
    }

    function Row({ item, busy, onToggle, onOpen }) {
      const badgeLabel = SOURCE_LABEL[item.source] || item.source || '未知来源'
      const managedRo = item.managed === 'guard'
      const isExternal = item.managed === 'external'
      const switchText = managedRo
        ? item.blocked
          ? '已屏蔽'
          : '可加载'
        : item.enabled
          ? '已启用'
          : isExternal
            ? '已屏蔽'
            : '已停用'
      return h(
        'div',
        {
          className: item.enabled ? 'skm-row' : 'skm-row off',
          onClick: () => onOpen(item),
          title: item.path || item.name,
        },
        h(
          'div',
          { className: 'skm-main' },
          h(
            'div',
            { className: 'skm-line' },
            h('span', { className: 'skm-name' }, item.name),
            h(Badge, null, badgeLabel),
            managedRo ? h(Badge, { dashed: true }, '只读') : null,
            isExternal ? h(Badge, null, '外部包') : null,
            item.modelInvocable === false ? h(Badge, null, '仅手动') : null,
            item.bytes ? h(Badge, null, `${Math.max(1, Math.round(item.bytes / 1024))} KB`) : null,
            item.path && item.managed === 'disk'
              ? h('span', { className: 'skm-badge' }, item.enabled ? 'skills/' : 'skills-off/')
              : null,
          ),
          h('p', { className: 'skm-desc' }, item.description || '（该技能没有 description）'),
        ),
        h(
          'div',
          { className: 'skm-side' },
          h(
            'button',
            {
              type: 'button',
              className: item.enabled ? 'skm-sw on' : 'skm-sw off',
              disabled: busy,
              onClick: (event) => {
                event.stopPropagation()
                onToggle(item)
              },
            },
            busy ? '处理中' : switchText,
          ),
        ),
      )
    }

    function Preview({ state, onClose }) {
      useEffect(() => {
        const onKey = (event) => {
          if (event.key === 'Escape') onClose()
        }
        window.addEventListener('keydown', onKey)
        return () => window.removeEventListener('keydown', onKey)
      }, [onClose])
      if (!state) return null
      const close = (event) => {
        if (event && event.target !== event.currentTarget) return
        onClose()
      }
      return h(
        'div',
        { className: 'skm-modal', onClick: close },
        h(
          'div',
          { className: 'skm-doc' },
          h(
            'div',
            { className: 'skm-doc-head' },
            h('strong', null, state.name),
            h('span', { className: 'skm-doc-path' }, state.path || (state.from === 'service' ? '来自技能服务' : '')),
            h('button', { type: 'button', className: 'skm-btn', onClick: onClose }, '关闭'),
          ),
          state.loading
            ? h('pre', { className: 'skm-doc-body' }, '读取中…')
            : state.error
              ? h('pre', { className: 'skm-doc-body' }, `读取失败：${state.error}`)
              : h('pre', { className: 'skm-doc-body' }, state.text || '（空文件）'),
        ),
      )
    }

    function Page() {
      const [data, setData] = useState(null)
      const [loading, setLoading] = useState(true)
      const [error, setError] = useState('')
      const [query, setQuery] = useState('')
      const [filter, setFilter] = useState('all')
      const [busy, setBusy] = useState('')
      const [preview, setPreview] = useState(null)
      const alive = useRef(true)

      useEffect(() => {
        alive.current = true
        return () => {
          alive.current = false
        }
      }, [])

      const load = useCallback(async () => {
        setLoading(true)
        const res = await api({ op: 'status' })
        if (!alive.current) return
        if (res && res.ok) {
          setData(res)
          setError(res.liveError || '')
        } else {
          setError((res && res.error) || '读取技能列表失败')
        }
        setLoading(false)
      }, [])

      useEffect(() => {
        load()
      }, [load])

      const items = (data && data.items) || []
      const counts = (data && data.counts) || { total: 0, enabled: 0, disabled: 0 }

      const shown = useMemo(() => {
        const q = query.trim().toLowerCase()
        return items.filter((item) => {
          if (filter === 'on' && !(item.enabled && (item.managed === 'disk' || item.managed === 'external'))) return false
          if (filter === 'off' && !((item.managed === 'disk' || item.managed === 'external') && !item.enabled)) return false
          if (filter === 'ro' && item.managed !== 'guard') return false
          if (!q) return true
          return `${item.name} ${item.description} ${item.source}`.toLowerCase().includes(q)
        })
      }, [items, query, filter])

      const toggle = useCallback(
        async (item) => {
          setBusy(item.id)
          const res = await api({ op: 'setEnabled', id: item.id, enabled: !item.enabled })
          if (!alive.current) return
          setBusy('')
          if (res && res.ok) {
            if (res.changed) await load()
            setError('')
          } else {
            setError((res && res.error) || '切换失败')
          }
        },
        [load],
      )

      const open = useCallback(async (item) => {
        setPreview({ name: item.name, path: item.path || '', loading: true, text: '', error: '' })
        const res = await api({ op: 'read', id: item.id })
        if (!alive.current) return
        setPreview({
          name: item.name,
          path: (res && res.path) || item.path || '',
          loading: false,
          text: (res && res.text) || '',
          error: res && res.ok ? '' : (res && res.error) || '读取失败',
          from: res && res.from,
        })
      }, [])

      return h(
        'div',
        { className: 'skm-page' },
        h('style', null, CSS),
        h(
          'div',
          { className: 'skm-head' },
          h(
            'div',
            null,
            h('h2', { className: 'skm-title' }, '技能管理'),
            h(
              'p',
              { className: 'skm-sub' },
              `共 ${counts.total} 个 · 启用 ${counts.enabled} · 停用 ${counts.disabled}` +
                (counts.external ? ` · 外部包 ${counts.external}` : ''),
              data && data.home ? ` · 根目录 ` : '',
              data && data.home ? h('code', null, data.home) : null,
            ),
          ),
          h(
            'div',
            { style: { display: 'flex', gap: '8px' } },
            h('button', { type: 'button', className: 'skm-btn', onClick: load }, loading ? '刷新中…' : '刷新'),
          ),
        ),
        h(
          'div',
          { className: 'skm-tools' },
          h('input', {
            className: 'skm-search',
            placeholder: '搜索名称 / 描述 / 来源…',
            value: query,
            onChange: (event) => setQuery(event.target.value),
          }),
          h(
            'button',
            { type: 'button', className: filter === 'all' ? 'skm-chip on' : 'skm-chip', onClick: () => setFilter('all') },
            `全部 ${counts.total}`,
          ),
          h(
            'button',
            { type: 'button', className: filter === 'on' ? 'skm-chip on' : 'skm-chip', onClick: () => setFilter('on') },
            `已启用 ${counts.enabled}`,
          ),
          h(
            'button',
            { type: 'button', className: filter === 'off' ? 'skm-chip on' : 'skm-chip', onClick: () => setFilter('off') },
            `已停用 ${counts.disabled}`,
          ),
          h(
            'button',
            { type: 'button', className: filter === 'ro' ? 'skm-chip on' : 'skm-chip', onClick: () => setFilter('ro') },
            '插件提供',
          ),
        ),
        error ? h('div', { className: 'skm-err' }, error) : null,
        h(
          'div',
          { className: 'skm-list' },
          loading && !items.length
            ? h('div', { className: 'skm-empty' }, '读取中…')
            : shown.length
              ? shown.map((item) =>
                  h(Row, { key: item.id, item, busy: busy === item.id, onToggle: toggle, onOpen: open }),
                )
              : h('div', { className: 'skm-empty' }, '没有匹配的技能'),
        ),
        data
          ? h(
              'div',
              { className: 'skm-foot' },
              h('span', null, `启用目录 ${data.dirs.enabled}`),
              h('span', null, `停用目录 ${data.dirs.disabled}`),
            )
          : null,
        h(Preview, { state: preview, onClose: () => setPreview(null) }),
      )
    }

    function SideIcon() {
      return h(
        'span',
        { className: 'skm-icon', 'aria-hidden': 'true' },
        h(
          'svg',
          { width: 18, height: 18, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 1.8 },
          h('rect', { x: 3.5, y: 3.5, width: 7, height: 7, rx: 1.6 }),
          h('rect', { x: 13.5, y: 3.5, width: 7, height: 7, rx: 1.6 }),
          h('rect', { x: 3.5, y: 13.5, width: 7, height: 7, rx: 1.6 }),
          h('path', { d: 'M16.9 13.9v6.6M13.6 17.2h6.6', strokeLinecap: 'round' }),
        ),
      )
    }

    const inject = ['slots']

    function apply(ctx) {
      const slots = ctx.get('slots')
      if (slots === undefined) return
      slots.inject('main', () => slots.register({ name: 'main', key: PANEL_ID }, Page))
      slots.inject('sidebar.panellist', () =>
        slots.register(
          { name: 'sidebar.panellist', id: PANEL_ID, order: 23, label: () => '技能管理' },
          SideIcon,
        ),
      )
    }

    exports.apply = apply
    exports.inject = inject
    exports.Page = Page
    return module.exports
  },
})
