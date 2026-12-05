# agy-mods

Antigravity CLI (`agy`) 向けのカスタム `statusLine` / `title` スクリプト集です。
フッターにセッション情報・モデル・コンテキスト使用量・クォータ使用率・読み込み済み Markdown / スキルを表示し、ターミナルのウィンドウタイトルを動的に更新します。

## 表示イメージ

ウィンドウタイトル（`title`）:

```text
セッション名 - agy-mods ⎇ main
```

フッター（`statusLine`）:

```text
セッション名 │ agy-mods ⎇ main          gemini-4-neon high ██░░ 42% 84k/200k │ 5h ███░ 85.5% ~14:30 │ 7d ██░░ 60% │ auto
MD  3 │ cxt:[~/.gemini/GEMINI.md], skill:[conversations, agy-customizations]
MD  2 │ README.md, docs/guide.md
```

## 仕様

### 1 行目左 / ウィンドウタイトル

- **セッション名**: `conversation_title` → `conversation_id` / `session_id` の先頭 8 文字 → `new` の順で解決します。
- **作業フォルダ / git ブランチ**: フォルダ名と現在のブランチ名（detached HEAD は `@<7文字>`）を表示します。`.git/HEAD`（worktree の `.git` ファイル含む）を直接読み取るため、外部プロセスを起動しません。
- **幅の自動調整**: ターミナル幅が狭い場合は右側のメトリクスを優先し、セッション名 → ブランチ → フォルダの順に省略して 1 行内に収めます（全角文字幅に対応）。

### 1 行目右

- **モデル / effort**: モデル名を短縮表示し、`effort` を添えます（`medium` は `med`）。
- **コンテキストウィンドウ使用量**: `current_usage`（入力＋キャッシュトークン）から現在占有量と使用率を 4 セルバーで表示します。初回リクエスト前は `-/1M` のように上限のみ表示します。
- **クォータ使用率**: `quota` の `remaining_fraction` から使用率を算出します。`gemini-*` と `3p-*` の両方が含まれる場合は選択中モデルに合うグループを優先し、`5h` 系のみローカル時刻のリセット予定（`~HH:MM`）を併記します。
- **色分け**: 50% 未満は緑、50% 以上は黄、80% 以上は赤で表示します。
- **モード**: `cycle_mode`（`auto`, `plan`, `accept-edits` など）が設定されていれば末尾に表示します。

### 2〜3 行目（`MD`）

2 行目に自動ロード分（`cxt:[...]`）とスキル（`skill:[...]`）を `MD <数> │ ` 付きでまとめ、会話中に追加で読み込んだワークスペース内の Markdown がある場合は改行して 3 行目に `MD <追加数> │ ` 付きで 1 行分だけ表示します。空のグループ・空行は省略し、合計 0 件のときは 2 行目以降を出力しません。各行で幅を超える場合は `+N` により残余件数を示します。

- **`cxt:[...]`**（シアン色・自動ロードされるルール系 Markdown のみ）:
  - ワークスペース階層（`cwd` から `.git` ルートまで）: `GEMINI.md`, `AGENTS.md`, `.agents/rules/*.md`（`.agent` / `_agents` / `_agent` を含む）
  - グローバル: `~/.gemini/GEMINI.md`, `~/.gemini/AGENTS.md`, `~/.gemini/config/GEMINI.md`, `~/.gemini/config/AGENTS.md`, `~/.gemini/config/rules/*.md`
- **`skill:[...]`**:
  - `skills/<name>/` 配下の Markdown 読込をスキル名単位で集約表示します（新しい順・重複排除）。
- **3 行目（追加読込分・1 行のみ）**:
  - `transcript.jsonl` 内の `read_file` / `view_file` 呼び出しから、ワークスペース内の `.md` / `.markdown` を新しい順・重複排除で表示します。コンパクション発生時は履歴をリセットします。
- **除外対象**:
  - ルールでもスキルでもないワークスペース外のファイル（`brain/.../scratch/` など）は表示しません。
- **環境変数**:
  - `AGY_STATUS_SHOW_EMPTY_MD=1` を設定すると、0 件時にも `MD  0` を表示します。

## 要件

- Node.js 18 以上（外部パッケージ依存なし）

## 導入

### 1. リポジトリを配置する

```sh
git clone <このリポジトリのURL>
```

### 2. `settings.json` に設定する

`~/.gemini/antigravity-cli/settings.json`（Windows では `%USERPROFILE%\.gemini\antigravity-cli\settings.json`）に `statusLine` と `title` を追記します。どちらか片方のみ設定することも可能です。

```json
{
  "statusLine": {
    "type": "command",
    "command": "node <リポジトリの絶対パス>/bin/statusline.mjs",
    "enabled": true,
    "padding": 0,
    "stack_with_default": false
  },
  "title": {
    "type": "command",
    "command": "node <リポジトリの絶対パス>/bin/title.mjs",
    "enabled": true
  }
}
```

- Windows でもスラッシュ区切り（例: `node C:/path/to/agy-mods/bin/statusline.mjs`）で動作します。
- パスに空白が含まれる場合は引用符で囲んでください（例: `node "C:/path with space/gemini-mods/bin/statusline.mjs"`）。

Antigravity CLI 内から `/statusline`（設定・オン/オフ）や `/title`（オン/オフ）コマンドで切り替えることもできます。

```text
/statusline node <リポジトリの絶対パス>/bin/statusline.mjs
```

## 構成

```text
bin/
  statusline.mjs       # statusLine コマンドのエントリポイント (stdin JSON -> stdout ANSI)
  title.mjs            # title コマンドのエントリポイント (stdin JSON -> stdout プレーンテキスト)
lib/
  format.mjs           # ANSI 装飾・全角対応の表示幅計算・切り詰め・数値/時刻整形
  git.mjs              # .git/HEAD 直接読込によるブランチ取得
  title-bar.mjs        # セッション名・フォルダ・ブランチの整形
  token-limit.mjs      # モデル・コンテキスト・クォータのゲージ描画
  markdown-files.mjs   # ルール検出・transcript.jsonl 抽出・cxt/skill グループ描画
  render.mjs           # statusLine / title 全体の組み立て
tests/
  *.test.mjs           # Node.js 標準 test runner によるユニットテスト
```

## 開発・テスト

ユニットテストを実行します。

```sh
npm test
```

または:

```sh
node --test tests/*.test.mjs
```

単体で出力を確認したい場合は、JSON を標準入力から渡します。

```sh
echo '{"cwd":".","conversation_title":"demo","terminal_width":100,"model":{"display_name":"Gemini 4 Neon (High)","effort":"high"}}' | node bin/statusline.mjs
```

## 補足

- `agy` CLI 側で `statusLine` に渡される `transcript_path` が `.gemini/antigravity/brain/...` を指す場合でも、`.gemini/antigravity-cli/brain/...` 等へ自動フォールバックして読み込みます。
- `quota` バケットの内訳や `conversation_title` の有無は Antigravity CLI のバージョン・プラン・セッション状態に依存します。
