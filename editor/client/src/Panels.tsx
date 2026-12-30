import { useLayoutEffect, useRef } from 'react'
import { useForm } from 'react-hook-form'
import { Form } from '@/components/ui/form'
import { X, Check, Download, Copy, FolderOpen, FileCode2, LockKeyhole } from 'lucide-react'
import type { Item } from '@shared/schema'
import { Btn } from './Controls'
import { center, clamp, point } from './geometry'
import { allowManifests } from './generator'
import type { Studio } from './studio'

type Props = { c: Studio }
const editLabel = { node: 'サービス', edge: '接続線', note: '付箋', text: 'テキスト', frame: 'グループ枠' }
export function EditBox({ c, i }: Props & { i: Item }) {
  const form = useForm({ defaultValues: { name: i.name, detail: i.kind === 'node' ? i.detail : '' } })
  const edit = c.edit!
  const width = Math.min(304, c.width - 24)
  const name = i.kind === 'edge' ? 'ラベル' : i.kind === 'text' || i.kind === 'note' ? '本文' : '名前'
  const anchor = i.kind === 'edge' && i.tag ? i.tag : center(i.box)
  const p = c.project(anchor)
  const offset = i.kind === 'edge' ? 26 : (i.box.w * c.view.z) / 2 + 20
  const left = clamp(
    p.x + offset + width < c.width - 12 ? p.x + offset : p.x - offset - width,
    12,
    c.width - width - 12,
  )
  const maxH = i.kind === 'node' ? 250 : i.kind === 'note' ? 238 : 188
  const top = clamp(p.y - maxH / 2, 16, c.height - maxH - 16)
  const apply = () => {
    const values = form.getValues()
    c.applyEdit(values.name, values.detail)
  }
  useLayoutEffect(() => {
    c.finishEdit = apply
    form.setFocus(edit.detail && i.kind === 'node' ? 'detail' : 'name', { shouldSelect: true })
    return () => {
      c.finishEdit = undefined
    }
  }, [i])
  return (
    <section
      data-edit=""
      data-testid="edit-panel"
      className="edit surface"
      aria-label={editLabel[i.kind] + 'を編集'}
      style={{ width, left, top }}
    >
      <div className="menu-heading">
        <h2>{editLabel[i.kind]}を編集</h2>
        <Btn idKey="cancel-edit" label="キャンセル" glyph={X} size={17} onClick={() => c.cancel()} />
      </div>
      <Form {...form}>
        <form
          onSubmit={(e) => {
            e.preventDefault()
            apply()
          }}
          onKeyDown={(e) => {
            if (e.nativeEvent.isComposing) return
            if (e.key === 'Enter' && !(i.kind === 'note' && e.shiftKey)) {
              e.preventDefault()
              apply()
            }
          }}
        >
          <label>
            {name}
            {i.kind === 'note' ? (
              <textarea
                autoComplete="off"
                {...form.register('name')}
                rows={3}
                data-testid="input-name"
                maxLength={600}
              />
            ) : (
              <input
                autoComplete="off"
                {...form.register('name')}
                data-testid="input-name"
                maxLength={i.kind === 'node' ? 160 : 100}
                placeholder={i.kind === 'edge' ? '例：HTTPS、SQL' : undefined}
              />
            )}
          </label>
          {i.kind === 'node' && (
            <label>
              補足
              <input
                autoComplete="off"
                {...form.register('detail')}
                data-testid="input-detail"
                maxLength={200}
                placeholder="種類やポート番号"
              />
            </label>
          )}
          <div className="form-row">
            <span>
              {i.kind === 'note' ? 'Shift + Enter で改行' : i.kind === 'edge' ? '空欄でラベルを削除' : ''}
            </span>
            <Btn idKey="apply-edit" label="完了" className="primary" type="submit" glyph={Check} size={16}>
              完了
            </Btn>
          </div>
        </form>
      </Form>
    </section>
  )
}

const shortcuts = [
  ['選択・移動', 'V'],
  ['表示位置を移動', 'Space + ドラッグ'],
  ['複数選択', 'Shift + クリック'],
  ['範囲選択', '余白をドラッグ'],
  ['名前やラベルの編集', 'ダブルクリック'],
  ['サービスを追加', 'N'],
  ['接続線', 'C'],
  ['テキスト / 付箋 / グループ枠', 'T / S / F'],
  ['少しずつ移動', '矢印キー'],
  ['10 ずつ移動', 'Shift + 矢印キー'],
  ['元に戻す / やり直す', 'Ctrl Z / Ctrl Shift Z'],
  ['コピー / 貼り付け', 'Ctrl C / Ctrl V'],
  ['複製 / 削除', 'Ctrl D / Delete'],
  ['全体表示 / 等倍', '0 / 1'],
  ['開く / SVGを保存', 'Ctrl O / Ctrl S'],
  ['操作をキャンセル', 'Esc'],
]
function Help() {
  return (
    <div className="help-content">
      <p>
        「マニフェストから生成」に Compose・Kubernetes の YAML または Wrangler の JSON / JSONC
        を貼り付けると、新しい図を作れます。複数ファイルの一括ドロップにも対応しています。
      </p>
      <p>
        koseizu の SVG をドロップするか、SVG
        コードを貼り付けてください。編集後は「SVGを保存」で手元に残せます。
      </p>
      <p>
        接続線はアイコンを2つ順に選ぶか、選択中のアイコンの左右に出る丸からドラッグします。折れ曲がった線は中央の丸を動かして調整できます。
      </p>
      <p>枠を動かすと中の要素も動きます。枠の四隅でサイズを調整でき、枠を削除しても中の要素は残ります。</p>
      <h3>キーボードとマウス</h3>
      <dl>
        {shortcuts.map(([action, key]) => (
          <div key={action}>
            <dt>{action}</dt>
            <dd>
              <kbd>{key}</kbd>
            </dd>
          </div>
        ))}
      </dl>
      <p>
        Mac では Ctrl の代わりに Command
        を使えます。タッチ操作は2本指で拡大・縮小、余白のドラッグで表示位置を移動できます。
      </p>
      <p>
        読み込んだ図の処理はブラウザ内で行います。自動保存はないので、タブを閉じる前に SVG
        を保存してください。
      </p>
    </div>
  )
}
function Rename({ c }: Props) {
  const form = useForm({ defaultValues: { name: c.file.name.replace(/\.svg$/i, '') } })
  useLayoutEffect(() => form.setFocus('name', { shouldSelect: true }), [])
  return (
    <Form {...form}>
      <form onSubmit={form.handleSubmit(({ name }) => c.name(name))}>
        <label>
          ファイル名
          <input
            aria-label="ファイル名"
            data-testid="input-filename"
            {...form.register('name')}
            required
            maxLength={120}
          />
        </label>
        <div className="form-row">
          <span>拡張子は .svg です</span>
          <Btn idKey="confirm-rename" className="primary" type="submit" label="変更">
            変更
          </Btn>
        </div>
      </form>
    </Form>
  )
}
const exampleCompose = `services:
  web:
    ports: ["8080:80"]
    depends_on: [api]
  api:
    depends_on: [db, redis]
  db: {}
  redis: {}`

function Generate({ c }: Props) {
  const files = useRef<HTMLInputElement>(null)
  const form = useForm({ defaultValues: { code: '' } })
  const busy = Boolean(c.task)
  const empty = !form.watch('code').trim()
  return (
    <div className="manifest-pane">
      <p>Docker Compose・Kubernetes の YAML、または Wrangler の JSON / JSONC を使って構成図を作成します。</p>
      <input
        hidden
        ref={files}
        type="file"
        accept={allowManifests}
        multiple
        aria-label="マニフェストを選択"
        data-testid="input-manifests"
        onChange={(e) => {
          const list = Array.from(e.currentTarget.files ?? [])
          e.currentTarget.value = ''
          if (list.length) void c.generateFrom(list)
        }}
      />
      <button
        className={'file-drop hover-elevate ' + (c.draggingFile ? 'over' : '')}
        disabled={busy}
        data-testid="button-select-manifests"
        onClick={() => files.current?.click()}
      >
        <FileCode2 size={25} aria-hidden="true" />
        <span>ファイルを選択、またはドロップ</span>
        <small>複数選択可・合計 4 MiB まで</small>
      </button>
      <Form {...form}>
        <form onSubmit={form.handleSubmit((data) => c.generateFrom(data.code))}>
          <div className="code-heading">
            <label htmlFor="manifest-source">コードを貼り付け</label>
            <Btn
              idKey="use-compose"
              type="button"
              label="Composeの例を入力"
              disabled={busy}
              onClick={() => {
                form.setValue('code', exampleCompose)
                form.setFocus('code')
              }}
            >
              Composeの例を入力
            </Btn>
          </div>
          <textarea
            id="manifest-source"
            {...form.register('code')}
            data-testid="input-manifest-code"
            rows={7}
            readOnly={busy}
            spellCheck={false}
            autoComplete="off"
            autoCorrect="off"
            autoCapitalize="off"
            placeholder={'services:\n  web:\n    depends_on: [api]\n  api: {}'}
          />
          {c.manifestError && (
            <p role="alert" data-testid="text-import-error" className="manifest-error">
              {c.manifestError}
            </p>
          )}
          <div className="generate-actions">
            <span>
              <LockKeyhole aria-hidden="true" size={15} />
              入力は端末内で処理
            </span>
            {busy ? (
              <Btn
                idKey="stop-generation"
                type="button"
                label="中止"
                className="secondary"
                onClick={() => c.show(null)}
              >
                中止
              </Btn>
            ) : (
              <Btn
                idKey="submit-manifest"
                type="submit"
                label="図を生成"
                disabled={empty}
                className="primary"
              >
                図を生成
              </Btn>
            )}
          </div>
          {busy && (
            <div role="status" className="generating" data-testid="status-generating">
              構成図を生成しています…
            </div>
          )}
        </form>
      </Form>
    </div>
  )
}
const titles = {
  generate: 'マニフェストから生成',
  help: '操作ガイド',
  replace: '編集中の図を切り替えますか？',
  rename: 'ファイル名を変更',
  source: 'SVGコード',
  png: 'PNG画像の書き出し',
}
export function Modal({ c }: Props) {
  const box = useRef<HTMLDialogElement>(null)
  const text = useRef<HTMLTextAreaElement>(null)
  const modal = c.modal!
  useLayoutEffect(() => {
    const el = box.current!
    el.showModal()
    return () => el.close()
  }, [])
  return (
    <dialog
      data-testid={'dialog-' + modal}
      className={'modal surface modal-' + modal}
      ref={box}
      aria-labelledby="dialog-heading"
      onCancel={(e) => {
        e.preventDefault()
        c.show(null)
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) c.show(null)
      }}
    >
      <div className="dialog-body">
        <div className="menu-heading">
          <h2 id="dialog-heading">{titles[modal]}</h2>
          <Btn idKey="close-dialog" label="閉じる" glyph={X} onClick={() => c.show(null)} />
        </div>
        {modal === 'help' && <Help />}
        {modal === 'generate' && <Generate c={c} />}
        {modal === 'rename' && <Rename c={c} />}
        {modal === 'replace' && (
          <>
            <p>「{c.file.name}」に未保存の変更があります。切り替えると、保存していない内容は失われます。</p>
            <div className="dialog-actions">
              <Btn
                idKey="cancel-replace"
                label="キャンセル"
                className="secondary"
                onClick={() => c.show(null)}
              >
                キャンセル
              </Btn>
              <Btn
                idKey="confirm-replace"
                label="保存せずに切り替え"
                className="primary"
                onClick={() => c.replace()}
              >
                保存せずに切り替え
              </Btn>
            </div>
          </>
        )}
        {modal === 'source' && (
          <>
            <p>
              ダウンロードできない場合は、このコードをテキストファイルに貼り付け、拡張子を .svg
              にして保存できます。
            </p>
            <textarea
              data-testid="text-svg-source"
              aria-label="SVGコード"
              spellCheck={false}
              ref={text}
              readOnly
              value={c.output}
              onFocus={(e) => e.currentTarget.select()}
            />
            <div className="dialog-actions">
              <Btn
                idKey="select-source"
                label="コードを全選択"
                className="secondary"
                onClick={() => {
                  text.current?.focus()
                  text.current?.select()
                }}
              >
                全選択
              </Btn>
              <Btn
                idKey="copy-all"
                label="コピー"
                glyph={Copy}
                className="primary"
                onClick={async () => {
                  text.current?.focus()
                  text.current?.select()
                  try {
                    await navigator.clipboard.writeText(c.output)
                    c.show(null)
                    c.tell('SVG コードをコピーしました')
                  } catch {
                    text.current?.select()
                    if (document.execCommand('copy')) {
                      c.show(null)
                      c.tell('SVG コードをコピーしました')
                    }
                  }
                }}
              >
                コピー
              </Btn>
            </div>
          </>
        )}
        {modal === 'png' && (
          <>
            <img
              src={c.imageURL}
              data-testid="preview-png"
              className="png-image"
              alt="書き出す構成図"
              decoding="async"
            />
            <p>PNG は画像として保存されます。後で編集するには SVG も保存してください。</p>
            <div className="dialog-actions">
              <a
                data-testid="download-png"
                className="btn primary hover-elevate"
                href={c.imageURL}
                download={c.file.name.replace(/\.svg$/i, '.png')}
              >
                <Download size={17} />
                PNGを保存
              </a>
            </div>
          </>
        )}
      </div>
    </dialog>
  )
}
export function DropMask() {
  return (
    <div className="drop-mask" data-testid="file-dropzone">
      <div>
        <FolderOpen size={38} />
        SVG またはマニフェストをドロップ
      </div>
    </div>
  )
}
