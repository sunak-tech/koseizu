import type { ReactNode, ButtonHTMLAttributes } from 'react'
import type { LucideIcon } from 'lucide-react'
import {
  AlignHorizontalJustifyCenter,
  AlignVerticalJustifyCenter,
  ArrowRightLeft,
  ArrowUpRight,
  Check,
  ChevronDown,
  CircleHelp,
  ClipboardCopy,
  CodeXml,
  Copy,
  Crop,
  Download,
  FileImage,
  FileCode2,
  FilePlus2,
  FolderOpen,
  Frame,
  Hand,
  Maximize,
  Minus,
  MousePointer2,
  PencilLine,
  Plus,
  Redo2,
  RefreshCcw,
  Route,
  Scaling,
  Shapes,
  SquarePlus,
  StickyNote,
  Trash2,
  Type,
  Undo2,
  X,
  AlertCircle,
} from 'lucide-react'
import { Portal } from '@radix-ui/react-tooltip'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { itemColor, edgeTypes } from './drawing'
import { blank, samples } from './samples'
import { icons, iconNames, symbolArt } from './svg'
import type { Studio } from './studio'
import type { Tool, Arrow } from '@shared/schema'

type Props = { c: Studio }
type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  idKey: string
  label: string
  glyph?: LucideIcon
  shortcut?: string
  active?: boolean
  side?: 'top' | 'bottom' | 'left' | 'right'
  size?: number
}
export function Btn({
  idKey,
  label,
  glyph: Glyph,
  children,
  shortcut,
  active,
  side = 'bottom',
  size = 19,
  className = '',
  ...props
}: ButtonProps) {
  const core = (
    <button
      type="button"
      data-testid={'button-' + idKey}
      aria-label={label}
      aria-pressed={active}
      className={`btn hover-elevate active-elevate-2 ${active ? 'active' : ''} ${className}`}
      {...props}
    >
      {Glyph && <Glyph aria-hidden="true" size={size} strokeWidth={1.85} />}
      {children}
    </button>
  )
  if (props.disabled || (children && !shortcut && !className.includes('icon-only'))) return core
  return (
    <Tooltip>
      <TooltipTrigger asChild>{core}</TooltipTrigger>
      <Portal>
        <TooltipContent side={side} sideOffset={7} className="tip">
          {label}
          {shortcut && <kbd>{shortcut}</kbd>}
        </TooltipContent>
      </Portal>
    </Tooltip>
  )
}
export const Sep = () => <span className="sep" aria-hidden="true" />
export function MenuBox({
  title,
  children,
  c,
  className = '',
}: Props & { title: string; children: ReactNode; className?: string }) {
  return (
    <section
      data-pop=""
      data-testid={'menu-' + c.menu}
      aria-label={title}
      className={'menu surface ' + className}
    >
      <div className="menu-heading">
        <h2>{title}</h2>
        <Btn idKey={'close-' + c.menu} size={16} label="閉じる" glyph={X} onClick={() => c.closeMenu()} />
      </div>
      {children}
    </section>
  )
}
function History({ c, mobile = false }: Props & { mobile?: boolean }) {
  const prefix = mobile ? 'mobile-' : ''
  return (
    <div className={mobile ? 'history phone-history surface' : 'history desk-history'}>
      <Btn
        idKey={prefix + 'undo'}
        label="元に戻す"
        shortcut="Ctrl Z"
        glyph={Undo2}
        disabled={!c.past.length}
        onClick={() => c.undo()}
      />
      <Btn
        idKey={prefix + 'redo'}
        label="やり直す"
        shortcut="Ctrl Shift Z"
        glyph={Redo2}
        disabled={!c.future.length}
        onClick={() => c.undo(true)}
      />
    </div>
  )
}
function FileMenu({ c }: Props) {
  return (
    <MenuBox title="ファイル" c={c} className="file-menu">
      <div className="stack">
        <Btn idKey="new" label="新規作成" glyph={FilePlus2} onClick={() => c.open(blank)}>
          新規作成
        </Btn>
        <Btn idKey="rename-file" label="ファイル名を変更" glyph={PencilLine} onClick={() => c.show('rename')}>
          ファイル名を変更
        </Btn>
        <Btn
          idKey="trim"
          label="余白を整える"
          glyph={Crop}
          disabled={!c.doc.items.length}
          onClick={() => c.trim()}
        >
          余白を整える
        </Btn>
        <Btn
          idKey="reset"
          label="開いた時の図に戻す"
          glyph={RefreshCcw}
          disabled={c.doc.serialize() === c.original}
          onClick={() => c.open(c.file)}
        >
          開いた時の図に戻す
        </Btn>
      </div>
      <h3>サンプルを開く</h3>
      <div className="examples">
        {samples.map((s) => (
          <button
            key={s.name}
            data-testid={'sample-' + s.name}
            className="example hover-elevate active-elevate-2"
            onClick={() => c.open(s)}
          >
            <span>{s.stack}</span>
            <span>{s.title}</span>
            {c.original && c.file.svg === s.svg && <Check size={16} aria-label="開いている図" />}
          </button>
        ))}
      </div>
    </MenuBox>
  )
}
export function Header({ c }: Props) {
  return (
    <header className="header">
      <div className="left">
        <h1 data-testid="text-product">koseizu</h1>
        <Sep />
        <div className="file-area" data-pop="">
          <Btn
            idKey="files"
            label="ファイルとサンプル"
            aria-expanded={c.menu === 'files'}
            className="filename"
            onClick={() => c.toggle('files')}
          >
            <span data-testid="text-filename" title={c.file.name}>
              {c.file.name}
            </span>
            {c.dirty && (
              <span
                className="dirty"
                data-testid="status-dirty"
                title="未保存の変更"
                aria-label="未保存の変更"
              />
            )}
            <ChevronDown aria-hidden="true" size={16} />
          </Btn>
          {c.menu === 'files' && <FileMenu c={c} />}
        </div>
        <span className="history-sep">
          <Sep />
        </span>
        <History c={c} />
      </div>
      <div className="right">
        <Btn
          idKey="generate"
          label="マニフェストから生成"
          shortcut="YAML / JSONC"
          glyph={FileCode2}
          className="generate-button"
          size={18}
          onClick={() => c.show('generate')}
        >
          <span>マニフェストから生成</span>
        </Btn>
        <input
          aria-label="SVG またはマニフェストを選択"
          ref={(el) => {
            c.input = el
          }}
          type="file"
          hidden
          multiple
          accept=".svg,image/svg+xml,.yaml,.yml,.json,.jsonc"
          data-testid="input-svg"
          onChange={(e) => {
            const files = Array.from(e.currentTarget.files ?? [])
            e.currentTarget.value = ''
            void c.importFiles(files)
          }}
        />
        <Btn
          idKey="open"
          label="SVGを開く"
          shortcut="Ctrl O"
          glyph={FolderOpen}
          size={18}
          className="open"
          onClick={() => {
            c.closeMenu()
            c.input?.click()
          }}
        >
          <span>SVGを開く</span>
        </Btn>
        <div className="save-area" data-pop="">
          <div className="split">
            <Btn
              idKey="save"
              label="SVGを保存"
              shortcut="Ctrl S"
              size={18}
              glyph={Download}
              onClick={() => c.save()}
            >
              <span className="save-label">SVGを保存</span>
              <span className="save-short">保存</span>
            </Btn>
            <Btn
              idKey="exports"
              label="その他の書き出し"
              glyph={ChevronDown}
              size={17}
              aria-expanded={c.menu === 'save'}
              onClick={() => c.toggle('save')}
            />
          </div>
          {c.menu === 'save' && (
            <MenuBox c={c} title="その他の書き出し" className="export-menu">
              <div className="stack">
                <Btn
                  idKey="export-png"
                  glyph={FileImage}
                  label="PNG画像に書き出す"
                  onClick={() => void c.png()}
                >
                  PNG画像に書き出す
                </Btn>
                <Btn
                  idKey="copy-source"
                  glyph={ClipboardCopy}
                  label="SVGコードをコピー"
                  onClick={() => void c.copySource()}
                >
                  SVGコードをコピー
                </Btn>
                <Btn
                  idKey="show-source"
                  glyph={CodeXml}
                  label="SVGコードを表示"
                  onClick={() => c.show('source')}
                >
                  SVGコードを表示
                </Btn>
              </div>
            </MenuBox>
          )}
        </div>
      </div>
    </header>
  )
}
function Library({ c, change = false }: Props & { change?: boolean }) {
  const current = c.single
  return (
    <MenuBox
      c={c}
      title={change ? 'アイコンを変更' : 'サービスを追加'}
      className={'library ' + (change ? 'change-library' : '')}
    >
      <div className="icon-library">
        {icons.map((key) => (
          <button
            key={key}
            className="symbol hover-elevate active-elevate-2"
            data-testid={'icon-' + key}
            aria-pressed={change && current?.kind === 'node' && current.icon === key}
            aria-label={iconNames[key]}
            onClick={() => (change ? c.symbol(key) : c.choose('node', key))}
          >
            <svg width="34" height="34" viewBox="0 0 84 84" aria-hidden="true">
              <rect width="84" height="84" fill="#087cba" />
              <g
                fill="none"
                stroke="#fff"
                strokeWidth="3"
                strokeLinecap="round"
                strokeLinejoin="round"
                dangerouslySetInnerHTML={{ __html: symbolArt(key) }}
              />
            </svg>
            <span>{iconNames[key]}</span>
          </button>
        ))}
      </div>
    </MenuBox>
  )
}
const tools: [Tool, string, string, LucideIcon][] = [
  ['select', '選択', 'V', MousePointer2],
  ['hand', '手のひら', 'H', Hand],
  ['node', 'サービスを追加', 'N', SquarePlus],
  ['link', '接続線', 'C', ArrowUpRight],
  ['text', 'テキスト', 'T', Type],
  ['note', '付箋', 'S', StickyNote],
  ['frame', 'グループ枠', 'F', Frame],
]
export function ToolRail({ c }: Props) {
  return (
    <nav aria-label="作図ツール" className="rail surface" data-pop="">
      {tools.map(([tool, label, shortcut, Glyph]) => (
        <div key={tool} className="tool-wrap">
          {tool === 'node' && <Sep />}
          <Btn
            idKey={'tool-' + tool}
            label={label}
            shortcut={shortcut}
            glyph={Glyph}
            size={tool === 'link' ? 24 : 21}
            className={'tool tool-' + tool}
            active={c.space ? tool === 'hand' : c.menu === 'icons' ? tool === 'node' : c.tool === tool}
            side={c.small ? 'top' : 'right'}
            onClick={() => (tool === 'node' ? c.toggle('icons') : c.choose(tool))}
          />
        </div>
      ))}
      {c.menu === 'icons' && <Library c={c} />}
    </nav>
  )
}
const paints = [
  ['#087cba', 'ブルー'],
  ['#3453b2', '紺'],
  ['#138274', 'ティール'],
  ['#368246', 'グリーン'],
  ['#b36111', 'オレンジ'],
  ['#be4355', 'レッド'],
  ['#7454af', 'パープル'],
  ['#243444', 'スレート'],
  ['#17212b', '黒'],
  ['#576c7e', 'グレー'],
  ['#a7b1bb', '薄いグレー'],
  ['#ffffff', '白'],
]
const notePaints = [
  ['#fff0a6', 'イエロー'],
  ['#ffd5b0', 'オレンジ'],
  ['#ffd4da', 'ピンク'],
  ['#e6dcff', 'パープル'],
  ['#c7e8ff', 'ブルー'],
  ['#b9eee7', 'ミント'],
  ['#d8f2b9', 'グリーン'],
  ['#e8eaf0', 'グレー'],
]
function Palette({ c, color }: Props & { color: string }) {
  return (
    <MenuBox title="色を変更" c={c} className="palette">
      <div className="swatches">
        {(c.single?.kind === 'note' ? notePaints : paints).map(([hex, name]) => (
          <button
            key={hex}
            aria-label={name}
            title={name}
            data-testid={'paint-' + hex.slice(1)}
            aria-pressed={color === hex}
            onClick={() => c.paint(hex)}
          >
            <span style={{ backgroundColor: hex }} />
          </button>
        ))}
      </div>
      <label className="custom-color">
        カスタムカラー
        <input
          type="color"
          data-testid="input-custom-color"
          aria-label="カスタムカラー"
          defaultValue={color}
          onChange={(e) => c.paint(e.target.value)}
        />
      </label>
    </MenuBox>
  )
}
export function ContextBar({ c }: Props) {
  const i = c.single
  if (!c.selection.length || c.tool !== 'select' || c.edit || c.activeDrag || c.space || c.menu === 'icons')
    return null
  const color = i ? itemColor(i) : ''
  const alignable = !i && c.chosen.filter((x) => x.kind !== 'edge' && x.kind !== 'frame').length > 1
  return (
    <aside
      aria-label="選択した要素の操作"
      className="context-bar surface"
      data-pop=""
      data-testid="selection-toolbar"
    >
      {i ? (
        <Btn
          idKey="edit"
          label="文字を編集"
          glyph={PencilLine}
          shortcut="Enter"
          onClick={() => c.startEdit(i)}
        />
      ) : (
        <span data-testid="text-selected-count" className="count">
          {c.selection.length} 件
        </span>
      )}
      {i && (
        <Btn idKey="palette" label="色を変更" className="icon-only" onClick={() => c.toggle('color')}>
          <span className="color-preview" style={{ backgroundColor: color }} />
        </Btn>
      )}
      {i?.kind === 'node' && (
        <>
          <Btn idKey="change-icon" label="アイコンを変更" glyph={Shapes} onClick={() => c.toggle('change')} />
          <Btn
            idKey="size"
            label="アイコンの大きさ"
            glyph={Scaling}
            className="size-btn"
            onClick={() => c.toggle('size')}
          />
          <Btn
            idKey="connect-selected"
            label="ここから接続"
            glyph={ArrowUpRight}
            size={22}
            onClick={() => c.choose('link')}
          />
        </>
      )}
      {i?.kind === 'edge' && (
        <>
          <Btn idKey="arrow" label="矢印の種類" className="arrow-choice" onClick={() => c.toggle('arrows')}>
            {edgeTypes[i.arrow]}
            <ChevronDown size={14} />
          </Btn>
          <Btn
            idKey="reverse"
            label="向きを反転"
            glyph={ArrowRightLeft}
            onClick={() => c.style(i.arrow, true)}
          />
          <Btn
            idKey="reroute"
            label="線を自動配置"
            glyph={Route}
            onClick={() => c.act(() => c.doc.resetWire(i))}
          />
        </>
      )}
      {alignable && (
        <>
          <Btn
            idKey="align-x"
            label="横位置を揃える"
            glyph={AlignHorizontalJustifyCenter}
            onClick={() => c.align('x')}
          />
          <Btn
            idKey="align-y"
            label="縦位置を揃える"
            glyph={AlignVerticalJustifyCenter}
            onClick={() => c.align('y')}
          />
        </>
      )}
      {!i && <Btn idKey="enclose" label="枠で囲む" glyph={Frame} onClick={() => c.enclose()} />}
      <Sep />
      {i?.kind !== 'edge' && (
        <Btn idKey="duplicate" label="複製" shortcut="Ctrl D" glyph={Copy} onClick={() => c.duplicate()} />
      )}
      <Btn
        idKey="delete"
        label={i?.kind === 'frame' ? '枠だけを削除' : '削除'}
        shortcut="Del"
        glyph={Trash2}
        className="danger"
        onClick={() => c.delete()}
      />
      {c.menu === 'color' && <Palette c={c} color={color} />}
      {c.menu === 'change' && <Library c={c} change />}
      {c.menu === 'arrows' && i?.kind === 'edge' && (
        <MenuBox title="矢印の種類" c={c} className="styles">
          <div className="stack">
            {(Object.entries(edgeTypes) as [Arrow, string][]).map(([a, t], n) => (
              <Btn key={a} idKey={'style-' + n} label={t} onClick={() => c.style(a)}>
                <svg width="38" height="16" viewBox="0 0 38 16" aria-hidden="true">
                  <path
                    d="M2 8 H36"
                    stroke="currentColor"
                    strokeWidth="1.5"
                    strokeDasharray={a === '-.->' ? '4 3' : undefined}
                  />
                  {a !== '---' && <path d="M36 8 l-7 -4 v8Z" fill="currentColor" />}
                  {a === '<-->' && <path d="M2 8 l7 -4 v8Z" fill="currentColor" />}
                </svg>
                {t}
                {a === i.arrow && <Check size={16} />}
              </Btn>
            ))}
          </div>
        </MenuBox>
      )}
      {c.menu === 'size' && i?.kind === 'node' && (
        <MenuBox title="アイコンの大きさ" c={c} className="styles">
          <div className="stack">
            {[56, 84, 112, 140].map((n) => (
              <Btn key={n} idKey={'size-' + n} label={n + ' px'} onClick={() => c.symbol(i.icon, n)}>
                {n} px{n === 84 ? '（標準）' : ''}
                {n === i.size && <Check size={16} />}
              </Btn>
            ))}
          </div>
        </MenuBox>
      )}
    </aside>
  )
}
function hint(c: Studio) {
  if (c.drag?.kind === 'move' && c.drag.moved) return 'Alt キーで吸着を解除'
  if (c.tool === 'link') return c.source ? '接続先のアイコンを選択' : '接続元のアイコンを選択'
  if (c.tool === 'frame') return 'ドラッグして枠を描く'
  if (c.tool === 'node') return iconNames[c.keyIcon] + 'を置く場所を選択'
  if (c.tool === 'note' || c.tool === 'text') return '追加する場所を選択'
  if (c.tool === 'hand' || c.space) return 'ドラッグでキャンバスを移動'
  if (c.edit) return 'Enter で確定　/　Esc でキャンセル'
  if (c.single?.kind === 'edge') return 'ダブルクリックでラベル編集　/　ラベルはドラッグで移動'
  if (c.single?.kind === 'frame') return '枠をドラッグでまとめて移動　/　四隅でサイズ変更'
  if (c.single?.kind === 'node') return '左右の丸から接続　/　ダブルクリックで編集'
  if (c.selection.length > 1) return 'ドラッグでまとめて移動'
  if (!c.doc.items.length) return 'サービスを追加するか、YAML・SVGをドロップ'
  if (c.small) return 'ピンチで拡大・縮小　/　ダブルタップで編集'
  return 'ドラッグで移動　/　ダブルクリックで編集'
}
export function BottomBar({ c }: Props) {
  const low = c.doc.page.y + c.doc.page.h
  const touchHint =
    c.small &&
    c.fitted &&
    c.view.y + c.view.z * low < c.height - 182 &&
    !c.selection.length &&
    c.tool === 'select' &&
    !c.menu &&
    !c.edit
  const hintClass = c.tool !== 'select' && c.tool !== 'hand' ? 'action-hint' : touchHint ? 'touch-hint' : ''
  return (
    <>
      <div className="bottom-left">
        <Btn
          idKey="help"
          label="操作ガイド"
          shortcut="?"
          glyph={CircleHelp}
          side="top"
          size={18}
          className="help"
        >
          <span>操作ガイド</span>
        </Btn>
        <History c={c} mobile />
      </div>
      <div aria-live="polite" data-testid="status-hint" className={'hint ' + hintClass}>
        {hint(c)}
      </div>
      <nav aria-label="表示倍率" className="zoom surface" data-pop="">
        <Btn
          idKey="zoom-out"
          label="縮小"
          glyph={Minus}
          size={17}
          shortcut="−"
          side="top"
          disabled={c.view.z <= 0.06}
          onClick={() => c.zoom(c.view.z / 1.2)}
        />
        <Btn idKey="zoom-menu" label="表示倍率を選ぶ" className="percent" onClick={() => c.toggle('zoom')}>
          <span data-testid="text-zoom">{Number((c.view.z * 100).toFixed(c.view.z < 0.1 ? 1 : 0))}%</span>
        </Btn>
        <Btn
          idKey="zoom-in"
          label="拡大"
          glyph={Plus}
          size={17}
          shortcut="+"
          side="top"
          disabled={c.view.z >= 5}
          onClick={() => c.zoom(c.view.z * 1.2)}
        />
        <Sep />
        <Btn
          idKey="fit"
          label="全体を表示"
          shortcut="0"
          glyph={Maximize}
          size={17}
          side="top"
          onClick={() => c.fit()}
        />
        {c.menu === 'zoom' && (
          <MenuBox title="表示倍率" c={c} className="zoom-menu">
            <div className="stack">
              {[0.5, 1, 1.5, 2].map((z) => (
                <Btn key={z} idKey={'zoom-' + 100 * z} label={100 * z + '%'} onClick={() => c.zoom(z)}>
                  {100 * z}%
                </Btn>
              ))}
              <Btn idKey="zoom-fit" label="全体を表示" onClick={() => c.fit()}>
                全体を表示
              </Btn>
            </div>
          </MenuBox>
        )}
      </nav>
      {c.notice && (
        <div
          role={c.notice.error ? 'alert' : 'status'}
          data-testid="status-message"
          className={'notice surface ' + (c.notice.error ? 'error' : '')}
        >
          {c.notice.error ? <AlertCircle size={18} /> : <Check size={18} />}
          <span>{c.notice.message}</span>
          <Btn idKey="dismiss" label="閉じる" size={17} glyph={X} onClick={() => c.tell('')} />
        </div>
      )}
    </>
  )
}
