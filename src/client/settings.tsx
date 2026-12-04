import React from "react"
import type { Context as ClientContext } from "@deepseek-ai/cordis"

/** The plugin profile entry id, which names its settings form. */
export const ENTRY_ID = "genui"

/** Section id in the settings dialog. */
export const SECTION_ID = "genui"

type FenceSection = "full" | "minimal" | false

interface GenuiConfig {
  fenceSection?: FenceSection
  renderUiTool?: boolean
  fenceFeedback?: boolean
}

interface LocaleService { getSnapshot(): { active: string }; subscribe(listener: () => void): () => void }

interface FormSnapshot { status: "loading" | "ready" | "unavailable"; value: unknown; user: unknown; writable: boolean }

interface ConfigForm {
  getSnapshot(): FormSnapshot
  subscribe(listener: () => void): () => void
  set(key: string, value: unknown): Promise<boolean>
  unset(key: string): Promise<boolean>
}

interface ConfigForms { get(entryId: string): ConfigForm | undefined }

interface LooseSlots {
  inject(name: string, register: () => unknown): unknown
  register(options: Record<string, unknown>, component: (props: never) => unknown): () => void
}

const UNAVAILABLE: FormSnapshot = { status: "unavailable", value: undefined, user: undefined, writable: false }

function noSubscribe(): () => void { return () => {} }

function lookup(ctx: ClientContext, name: string): unknown {
  try { return (ctx as unknown as { get: (n: string) => unknown }).get(name as never) } catch { return undefined }
}

/** The slot registry: a ctx property first, a service second. */
function slotsOf(ctx: ClientContext): LooseSlots | undefined {
  const direct = (ctx as unknown as { slots?: Partial<LooseSlots> }).slots
  if (typeof direct?.inject === "function" && typeof direct.register === "function") return direct as LooseSlots
  const loose = lookup(ctx, "slots") as Partial<LooseSlots> | undefined
  return typeof loose?.inject === "function" && typeof loose.register === "function" ? loose as LooseSlots : undefined
}

function localeOf(ctx: ClientContext): LocaleService | undefined {
  const locale = lookup(ctx, "locale") as Partial<LocaleService> | undefined
  return typeof locale?.getSnapshot === "function" && typeof locale.subscribe === "function" ? locale as LocaleService : undefined
}

/** The host form for this plugin entry, when the host has settings forms. */
function formOf(ctx: ClientContext): ConfigForm | undefined {
  const forms = lookup(ctx, "configForms") as Partial<ConfigForms> | undefined
  if (typeof forms?.get !== "function") return undefined
  const form = forms.get(ENTRY_ID) as Partial<ConfigForm> | undefined
  return typeof form?.getSnapshot === "function" && typeof form.subscribe === "function" && typeof form.set === "function"
    ? form as ConfigForm
    : undefined
}

function useFormSnapshot(form: ConfigForm | undefined): FormSnapshot {
  return React.useSyncExternalStore(
    form?.subscribe.bind(form) ?? noSubscribe,
    form === undefined ? () => UNAVAILABLE : () => form.getSnapshot(),
  )
}

/** The effective config, with the plugin defaults filled in. */
function configOf(snapshot: FormSnapshot): GenuiConfig {
  const value = typeof snapshot.value === "object" && snapshot.value !== null ? snapshot.value as GenuiConfig : {}
  return { fenceSection: value.fenceSection ?? "full", renderUiTool: value.renderUiTool ?? true, fenceFeedback: value.fenceFeedback ?? true }
}

const ROW = { display: "flex", alignItems: "center", gap: 8, margin: "6px 0" } as const
const NOTE = { margin: "6px 0", opacity: 0.75 } as const

function SectionEntry({ useLocale, form }: { useLocale?: (sel: (s: { active: string }) => string) => string; form?: ConfigForm }) {
  const lang = useLocale === undefined ? "zh" : useLocale(s => (s.active === "en" ? "en" : "zh"))
  const en = lang === "en"
  const snapshot = useFormSnapshot(form)
  const config = configOf(snapshot)
  const [notice, setNotice] = React.useState<string | undefined>(undefined)
  const disabled = form === undefined || snapshot.status !== "ready" || !snapshot.writable
  const write = async (key: string, value: unknown) => {
    if (form === undefined) return
    setNotice(undefined)
    try {
      const ok = await form.set(key, value)
      if (!ok) setNotice(en ? "Save failed" : "保存失败")
    } catch {
      setNotice(en ? "Save failed" : "保存失败")
    }
  }
  const fenceChoices: Array<[FenceSection, string, string]> = [
    ["full", en ? "Full" : "完整", en ? "every fence is rendered" : "每个 fence 都渲染"],
    ["minimal", en ? "Minimal" : "精简", en ? "only plain fences" : "只渲染基础 fence"],
    [false, en ? "Off" : "关闭", en ? "fences stay plain text" : "fence 保留为纯文本"],
  ]
  const rows: React.ReactNode[] = []
  rows.push(React.createElement("h3", { key: "title" }, en ? "GenUI" : "GenUI 设置"))
  if (form === undefined || snapshot.status === "unavailable") {
    rows.push(React.createElement("div", { key: "note", style: NOTE, role: "note" },
      en ? "No configForms service; edit cordis.patch.yml directly." : "无 configForms 服务，请直接编辑 cordis.patch.yml。"))
    rows.push(React.createElement("pre", { key: "yaml", style: { fontSize: 12, whiteSpace: "pre-wrap" } },
      '- id: genui\n  name: "@changfenhuang/dsh-genui"\n  config:\n    fenceSection: full'))
  } else if (snapshot.status !== "ready") {
    rows.push(React.createElement("p", { key: "loading", style: NOTE }, en ? "Loading…" : "加载中…"))
  } else {
    if (!snapshot.writable) rows.push(React.createElement("div", { key: "ro", style: NOTE, role: "note" }, en ? "Read only: this profile is not writable." : "只读：当前 profile 不可写。"))
    rows.push(React.createElement("div", { key: "fenceLabel", style: { fontWeight: 500 } }, en ? "Fence rendering" : "fence 渲染范围"))
    rows.push(React.createElement("div", { key: "fence", role: "radiogroup", "aria-label": en ? "Fence rendering" : "fence 渲染范围" },
      fenceChoices.map(([value, label, hint]) => React.createElement("label", { key: String(value), style: ROW },
        React.createElement("input", { type: "radio", name: "genui-fence-section", checked: config.fenceSection === value, disabled, onChange: () => void write("fenceSection", value) }),
        React.createElement("span", null, label),
        React.createElement("span", { style: { opacity: 0.7 } }, hint)))))
    rows.push(React.createElement("label", { key: "tool", style: ROW },
      React.createElement("input", { type: "checkbox", checked: config.renderUiTool !== false, disabled, onChange: e => void write("renderUiTool", e.target.checked) }),
      React.createElement("span", null, en ? "Render render_ui tool results as cards" : "把 render_ui 工具结果渲染成卡片")))
    rows.push(React.createElement("label", { key: "fb", style: ROW },
      React.createElement("input", { type: "checkbox", checked: config.fenceFeedback !== false, disabled, onChange: e => void write("fenceFeedback", e.target.checked) }),
      React.createElement("span", null, en ? "Store fence render receipts" : "记录 fence 渲染回执")))
  }
  if (notice !== undefined) rows.push(React.createElement("div", { key: "notice", style: NOTE, role: "status" }, notice))
  return React.createElement("section", null, rows)
}

export function registerSettingsSection(ctx: ClientContext): () => void {
  const slots = slotsOf(ctx)
  if (slots === undefined) return () => {}
  const dispose = slots.inject("settings.section", () => {
    const locale = localeOf(ctx)
    const lang = (): string => locale === undefined ? "zh" : locale.getSnapshot().active === "en" ? "en" : "zh"
    return slots.register({
      name: "settings.section",
      id: SECTION_ID,
      order: 95,
      label: () => (lang() === "en" ? "GenUI" : "GenUI 设置"),
      inject: () => ({ ...(locale === undefined ? {} : { hooks: { locale } }), form: formOf(ctx) }),
    }, SectionEntry as unknown as (props: never) => unknown)
  })
  return typeof dispose === "function" ? dispose as () => void : () => {}
}
