/**
 * dsh-skills-manager · Host 半侧
 *
 * 职责：
 * 1. 提供私有 HTTP 桥接 `POST /dsh-skills/api`，浏览器半侧的所有读写都走它；
 * 2. 汇总技能：磁盘（$DSH_HOME/skills 与 $DSH_HOME/skills-off）+ 运行时 `ctx.skills` 目录；
 * 3. 开关：磁盘技能 = 目录在 skills ↔ skills-off 之间搬移（与 DSH 自身启用/停用语义一致）；
 *    非磁盘技能（插件/预设提供）= 写入屏蔽名单，并由 `ctx.tools.guard` 拦截 `skill` 工具加载；
 * 4. 预览：优先 `ctx.skills.get(name)`，失败则直接读 SKILL.md。
 */
import fs from 'node:fs'
import fsp from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'

/** cordis 插件名（与 cordis.patch.yml 的 name 对应）。 */
export const name = 'skills-manager'

const API_PATH = '/dsh-skills/api'
const SKILL_TOOL = 'skill'
const MAX_BODY = 2 * 1024 * 1024
const MAX_PREVIEW = 512 * 1024
const BLOCK_FILE = 'skills-manager.json'

/* ------------------------------------------------------------------ 路径 */

function resolveHome() {
  const env = process.env.DSH_HOME
  if (typeof env === 'string' && env.trim() !== '') return path.resolve(env.trim())
  const profile = process.env.DSH_PROFILE_DIR
  if (typeof profile === 'string' && profile.trim() !== '') {
    const dir = path.resolve(profile.trim())
    if (path.basename(path.dirname(dir)) === 'profiles') return path.dirname(path.dirname(dir))
    return dir
  }
  return path.join(os.homedir(), '.dsh')
}

function dirs() {
  const home = resolveHome()
  return {
    home,
    enabled: path.join(home, 'skills'),
    disabled: path.join(home, 'skills-off'),
    blockFile: path.join(home, BLOCK_FILE),
  }
}

/**
 * 外部技能包根目录（不属于 DSH 本地技能库，但会以 provider 形式出现在会话目录里）。
 * 目前已知：dws（钉钉）把 16 个 dingtalk-* 技能放在 $DWS_HOME/skills/{multi,mono}。
 */
function externalRoots() {
  const env = process.env.DWS_HOME
  const home = typeof env === 'string' && env.trim() !== '' ? path.resolve(env.trim()) : path.join(os.homedir(), '.dws')
  return [path.join(home, 'skills', 'multi'), path.join(home, 'skills', 'mono')]
}

/* -------------------------------------------------------------- 屏蔽名单 */

function readBlocked(home) {
  try {
    const raw = fs.readFileSync(path.join(home, BLOCK_FILE), 'utf8')
    const data = JSON.parse(raw)
    const list = Array.isArray(data && data.blocked) ? data.blocked : []
    return new Set(list.map((x) => String(x)).filter(Boolean))
  } catch {
    return new Set()
  }
}

function writeBlocked(home, blocked) {
  const body = JSON.stringify({ blocked: Array.from(blocked).sort() }, null, 2)
  fs.writeFileSync(path.join(home, BLOCK_FILE), body, 'utf8')
}

/* ------------------------------------------------------------ frontmatter */

function unquote(value) {
  const v = String(value).trim()
  if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) {
    return v.slice(1, -1)
  }
  return v
}

function parseFrontmatter(text) {
  const out = {}
  const src = String(text || '').replace(/^\uFEFF/, '')
  if (!src.startsWith('---')) return out
  const end = src.indexOf('\n---', 3)
  if (end < 0) return out
  const block = src.slice(3, end)
  for (const line of block.split(/\r?\n/)) {
    const m = /^([A-Za-z0-9_-]+)\s*:\s*(.*)$/.exec(line.trim())
    if (!m) continue
    out[m[1]] = unquote(m[2])
  }
  return out
}

function titleFromBody(text) {
  const m = /^#\s+(.+)$/m.exec(String(text || ''))
  return m ? m[1].trim() : ''
}

/* --------------------------------------------------------------- 磁盘扫描 */

async function statSafe(p) {
  try {
    return await fsp.stat(p)
  } catch {
    return null
  }
}

/**
 * 扫描一个技能根目录。两种合法形态：
 *   <root>/<id>/SKILL.md      （bundle 型）
 *   <root>/<id>.md            （单文件型）
 * 返回的 entry 是"要搬移的顶层路径"，file 是正文路径。
 */
async function scanRoot(root, enabled) {
  const items = []
  let names = []
  try {
    names = await fsp.readdir(root)
  } catch {
    return items
  }
  for (const entry of names) {
    if (entry.startsWith('.')) continue
    const full = path.join(root, entry)
    const st = await statSafe(full)
    if (!st) continue
    let file = null
    let id = ''
    if (st.isDirectory()) {
      const candidate = path.join(full, 'SKILL.md')
      const cst = await statSafe(candidate)
      if (!cst || !cst.isFile()) continue
      file = candidate
      id = entry
    } else if (st.isFile() && entry.toLowerCase().endsWith('.md')) {
      file = full
      id = entry.replace(/\.md$/i, '')
    } else {
      continue
    }
    let text = ''
    let bytes = 0
    let mtime = 0
    try {
      const fst = await statSafe(file)
      bytes = fst ? fst.size : 0
      mtime = fst ? fst.mtimeMs : 0
      if (bytes <= MAX_PREVIEW) text = await fsp.readFile(file, 'utf8')
    } catch {
      /* 读不到正文也照样列出，只是没有描述 */
    }
    const meta = parseFrontmatter(text)
    items.push({
      id: String(meta.name || id),
      key: id.toLowerCase(),
      name: String(meta.name || id),
      description: String(meta.description || '').trim(),
      whenToUse: String(meta.whenToUse || meta['when-to-use'] || '').trim(),
      enabled,
      managed: 'disk',
      blocked: false,
      source: 'user-dsh',
      provider: 'filesystem',
      path: file,
      entry: full,
      bytes,
      mtime,
      modelInvocable: meta['disable-model-invocation'] === 'true' ? false : true,
      userInvocable: meta['user-invocable'] === 'false' ? false : true,
    })
  }
  return items
}

/** 扫描外部技能包（dws 等），去重后标记为 external：可屏蔽，但不搬移文件。 */
async function scanExternal(blocked) {
  const seenKey = new Set()
  const seenName = new Set()
  const items = []
  for (const root of externalRoots()) {
    for (const item of await scanRoot(root, true)) {
      if (seenKey.has(item.key) || seenName.has(item.name)) continue
      seenKey.add(item.key)
      seenName.add(item.name)
      items.push({
        ...item,
        managed: 'external',
        source: 'custom',
        provider: 'dws',
        enabled: !blocked.has(item.name),
      })
    }
  }
  return items
}

/* ------------------------------------------------------------------ 状态 */

async function buildStatus(ctx) {
  const d = dirs()
  const blocked = readBlocked(d.home)
  const disk = [
    ...(await scanRoot(d.enabled, true)),
    ...(await scanRoot(d.disabled, false)),
  ]
  const byKey = new Map()
  for (const item of disk) if (!byKey.has(item.key)) byKey.set(item.key, item)

  const external = await scanExternal(blocked)
  const externalByKey = new Map()
  for (const item of external) if (!externalByKey.has(item.key)) externalByKey.set(item.key, item)

  let live = []
  let liveError = null
  const skills = ctx.get('skills')
  if (!skills) {
    liveError = 'skills 服务不可用'
  } else {
    try {
      const listed = await skills.list({})
      live = Array.isArray(listed) ? listed : []
    } catch (error) {
      liveError = error && error.message ? error.message : String(error)
    }
  }

  const items = []
  const seen = new Set()
  for (const summary of live) {
    const skillName = String(summary && summary.name ? summary.name : '').trim()
    if (!skillName) continue
    const key = skillName.toLowerCase()
    seen.add(key)
    const onDisk = byKey.get(key)
    const outside = externalByKey.get(key)
    const invocation = summary.invocation || {}
    items.push({
      id: skillName,
      key,
      name: skillName,
      description: String(summary.description || '').trim(),
      whenToUse: summary.whenToUse ? String(summary.whenToUse).trim() : '',
      enabled: onDisk ? onDisk.enabled : outside ? !blocked.has(skillName) : !blocked.has(skillName),
      managed: onDisk ? 'disk' : outside ? 'external' : 'guard',
      blocked: blocked.has(skillName),
      source: String((outside && outside.source) || summary.source || ''),
      provider: String((outside && outside.provider) || summary.provider || ''),
      path: onDisk ? onDisk.path : outside ? outside.path : summary.path ? String(summary.path) : '',
      entry: onDisk ? onDisk.entry : outside ? outside.entry : '',
      bytes: onDisk ? onDisk.bytes : outside ? outside.bytes : 0,
      mtime: onDisk ? onDisk.mtime : outside ? outside.mtime : 0,
      modelInvocable: invocation.modelInvocable !== false,
      userInvocable: invocation.userInvocable !== false,
    })
  }
  for (const item of disk) {
    if (seen.has(item.key)) continue
    items.push(item)
  }
  for (const item of external) {
    if (seen.has(item.key)) continue
    items.push(item)
  }
  items.sort((a, b) => {
    if (a.enabled !== b.enabled) return a.enabled ? -1 : 1
    return a.name.localeCompare(b.name)
  })

  return {
    ok: true,
    home: d.home,
    dirs: { enabled: d.enabled, disabled: d.disabled, blockFile: d.blockFile },
    counts: {
      total: items.length,
      enabled: items.filter((x) => x.enabled).length,
      disabled: items.filter((x) => !x.enabled).length,
      live: live.length,
      external: external.length,
    },
    liveError,
    items,
  }
}

/* -------------------------------------------------------------- 开关实现 */

async function moveTo(sourceEntry, targetRoot) {
  if (!sourceEntry) throw new Error('缺少技能路径')
  const base = path.basename(sourceEntry)
  let target = path.join(targetRoot, base)
  let n = 1
  while (await statSafe(target)) {
    target = path.join(targetRoot, `${base}-${n}`)
    n += 1
    if (n > 999) throw new Error('目标目录重名过多')
  }
  await fsp.mkdir(targetRoot, { recursive: true })
  try {
    await fsp.rename(sourceEntry, target)
  } catch (error) {
    if (error && (error.code === 'EXDEV' || error.code === 'EPERM' || error.code === 'EBUSY')) {
      await fsp.cp(sourceEntry, target, { recursive: true })
      await fsp.rm(sourceEntry, { recursive: true, force: true })
    } else {
      throw error
    }
  }
  return target
}

async function setEnabled(ctx, request) {
  const id = String(request && request.id ? request.id : '').trim()
  const wanted = Boolean(request && request.enabled)
  if (!id) throw new Error('缺少技能 id')
  const d = dirs()

  /* 先定位这个技能当前挂在磁盘哪一侧 */
  const onEnabled = (await scanRoot(d.enabled, true)).find((x) => x.key === id.toLowerCase())
  const onDisabled = (await scanRoot(d.disabled, false)).find((x) => x.key === id.toLowerCase())
  const onDisk = onEnabled || onDisabled

  if (onDisk) {
    if (onDisk.enabled === wanted) {
      return { ok: true, changed: false, mode: 'disk', message: '状态未变化' }
    }
    const targetRoot = wanted ? d.enabled : d.disabled
    const moved = await moveTo(onDisk.entry, targetRoot)
    return {
      ok: true,
      changed: true,
      mode: 'disk',
      message: wanted ? `已启用 ${id}` : `已停用 ${id}`,
      target: moved,
      hint: '下一条消息起生效（技能目录按需重扫）',
    }
  }

  /* 外部技能包（dws 等）：只在屏蔽名单里记一笔，不动别人的安装目录 */
  const outside = (await scanExternal(readBlocked(d.home))).find((x) => x.key === id.toLowerCase())
  if (outside) {
    const blockedExternal = readBlocked(d.home)
    const already = blockedExternal.has(outside.name)
    if (wanted ? !already : already) {
      return { ok: true, changed: false, mode: 'external', message: '状态未变化' }
    }
    if (wanted) blockedExternal.delete(outside.name)
    else blockedExternal.add(outside.name)
    writeBlocked(d.home, blockedExternal)
    return {
      ok: true,
      changed: true,
      mode: 'external',
      message: wanted ? `已恢复加载 ${id}` : `已屏蔽加载 ${id}`,
      hint: `外部技能包（${outside.path}），文件留在原位；屏蔽后模型调用 skill 工具加载会被拦截`,
    }
  }

  /* 非磁盘技能：走屏蔽名单 + skill 工具守卫 */
  const blocked = readBlocked(d.home)
  if (wanted) blocked.delete(id)
  else blocked.add(id)
  writeBlocked(d.home, blocked)
  return {
    ok: true,
    changed: true,
    mode: 'guard',
    message: wanted ? `已恢复加载 ${id}` : `已屏蔽加载 ${id}`,
    hint: '该技能由插件/预设提供，无法移出磁盘；屏蔽后模型调用 skill 工具加载会被拦截',
  }
}

/* ---------------------------------------------------------------- 预览 */

async function readSkill(ctx, request) {
  const id = String(request && request.id ? request.id : '').trim()
  if (!id) throw new Error('缺少技能 id')
  const d = dirs()

  const skills = ctx.get('skills')
  if (skills) {
    try {
      const full = await skills.get(id, {})
      if (full && typeof full.content === 'string') {
        return { ok: true, id, from: 'service', path: full.path || '', text: full.content.slice(0, MAX_PREVIEW) }
      }
    } catch {
      /* 落到磁盘兜底 */
    }
  }
  const onEnabled = (await scanRoot(d.enabled, true)).find((x) => x.key === id.toLowerCase())
  const onDisabled = (await scanRoot(d.disabled, false)).find((x) => x.key === id.toLowerCase())
  const disk =
    onEnabled ||
    onDisabled ||
    (await scanExternal(readBlocked(d.home))).find((x) => x.key === id.toLowerCase())
  if (!disk) return { ok: false, error: `未找到技能正文：${id}` }
  const text = await fsp.readFile(disk.path, 'utf8')
  return { ok: true, id, from: 'disk', path: disk.path, text: text.slice(0, MAX_PREVIEW) }
}

/* ---------------------------------------------------------------- HTTP */

function sendJson(res, code, payload) {
  const body = JSON.stringify(payload)
  res.statusCode = code
  res.setHeader('content-type', 'application/json; charset=utf-8')
  res.setHeader('cache-control', 'no-store')
  res.end(body)
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = []
    let size = 0
    req.on('data', (chunk) => {
      size += chunk.length
      if (size > MAX_BODY) {
        reject(new Error('请求体过大'))
        req.destroy()
        return
      }
      chunks.push(chunk)
    })
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')))
    req.on('error', reject)
  })
}

function admit(req) {
  const remote = req.socket && req.socket.remoteAddress ? String(req.socket.remoteAddress) : ''
  if (remote === '127.0.0.1' || remote === '::1' || remote === '::ffff:127.0.0.1') return true
  const host = typeof req.headers.host === 'string' ? req.headers.host : ''
  const hostLocal = /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/i.test(host)
  if (hostLocal) return true
  const origin = req.headers.origin
  if (typeof origin !== 'string' || origin === '') return false
  try {
    return new URL(origin).host === host
  } catch {
    return false
  }
}

async function dispatch(ctx, request) {
  switch (request.op) {
    case 'status':
      return await buildStatus(ctx)
    case 'setEnabled':
      return await setEnabled(ctx, request)
    case 'read':
      return await readSkill(ctx, request)
    default:
      return { ok: false, error: `未知操作：${String(request.op)}` }
  }
}

/* --------------------------------------------------------------- 插件体 */

export const inject = []

export function apply(ctx) {
  /* 1. HTTP 桥接：浏览器半侧的唯一数据通道 */
  const registerRoute = () => {
    const web = ctx.get('webServer')
    if (!web) return null
    return web.register({
      kind: 'exact',
      path: API_PATH,
      handler: async (req, res) => {
        if (!admit(req)) {
          sendJson(res, 403, { ok: false, error: '请求来源不被允许' })
          return
        }
        if (req.method !== 'POST') {
          sendJson(res, 405, { ok: false, error: '仅接受 POST' })
          return
        }
        try {
          const raw = await readBody(req)
          const request = raw.trim() ? JSON.parse(raw) : {}
          sendJson(res, 200, await dispatch(ctx, request))
        } catch (error) {
          sendJson(res, 400, { ok: false, error: error && error.message ? error.message : String(error) })
        }
      },
    })
  }
  let routeDisposer = registerRoute()
  if (!routeDisposer) {
    const timer = setTimeout(() => {
      if (!routeDisposer) routeDisposer = registerRoute()
    }, 1200)
    ctx.effect(() => () => clearTimeout(timer))
  }
  ctx.effect(() => () => {
    try {
      if (typeof routeDisposer === 'function') routeDisposer()
    } catch {
      /* ignore */
    }
    routeDisposer = null
  })

  /* 2. 加载守卫：被屏蔽的技能，模型调 skill 工具也无法载入 */
  let guardDisposer = null
  const installGuard = () => {
    if (guardDisposer) return
    const tools = ctx.get('tools')
    if (!tools) return
    guardDisposer = tools.guard((exec) => {
      if (!exec || exec.name !== SKILL_TOOL) return undefined
      const args = exec.arguments
      const wanted = args && typeof args === 'object' ? args.name || args.skill : ''
      const key = String(wanted || '').trim()
      if (!key) return undefined
      const blocked = readBlocked(dirs().home)
      if (!blocked.has(key)) return undefined
      return { reason: `技能「${key}」已在 DSH 技能管理面板中屏蔽加载` }
    })
  }
  installGuard()
  if (!guardDisposer) {
    /* tools 服务可能晚于本插件就绪，延后重试一次即可 */
    const timer = setTimeout(installGuard, 1500)
    ctx.effect(() => () => clearTimeout(timer))
  }
  ctx.effect(() => () => {
    try {
      if (typeof guardDisposer === 'function') guardDisposer()
    } catch {
      /* ignore */
    }
    guardDisposer = null
  })
}
