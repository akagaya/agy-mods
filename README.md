# agy-mods

Antigravity CLI (`agy`) 向けのカスタム `statusLine` / `title` スクリプト集です。
フッターにセッション情報・モデル・コンテキスト使用量・クォータ使用率・読み込み済みルール / MCP / スキル / ファイルを表示し、ターミナルのウィンドウタイトルを動的に更新します。

## 表示イメージ

ウィンドウタイトル（`title`）:

```text
セッション名 - agy-mods ⎇ main
```

フッター（`statusLine`）:

```text
セッション名 │ agy-mods ⎇ main          gemini-4-neon high ██░░ 42% 84k/200k │ 5h ███░ 85.5% ~14:30 │ 7d ██░░ 60% │ auto
CTX  4 │ ctx:[~/.gemini/GEMINI.md], mcp:[sqlite-helper], skill:[conversations, agy-customizations]
MD   2 │ README.md, docs/guide.md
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

### 2 行目以降（コンテキスト表示）

2 行目に自動ロード分（`ctx:[...]`）・呼び出し済み MCP（`mcp:[...]`）・スキル（`skill:[...]`）を `CTX <数> │ ` 付きでまとめ、会話中に追加で読み込んだワークスペース内のファイルがある場合は改行して 3 行目以降に表示します。空のグループ・空行は省略し、合計 0 件のときは 2 行目以降を出力しません。

- **`ctx:[...]`**（シアン色・自動ロードされるルール系 Markdown のみ）:
  - ワークスペース階層（`cwd` から `.git` ルートまで）: `GEMINI.md`, `AGENTS.md`, `.agents/rules/*.md`（`.agent` / `_agents` / `_agent` を含む）
  - グローバル: `~/.gemini/GEMINI.md`, `~/.gemini/AGENTS.md`, `~/.gemini/config/GEMINI.md`, `~/.gemini/config/AGENTS.md`, `~/.gemini/config/rules/*.md`
- **`mcp:[...]`**:
  - `transcript.jsonl` 内の `tool_calls` から実際に呼び出された MCP サーバー名を新しい順・重複排除で表示します（コンパクション発生時は履歴をリセットします）。
  - ディスパッチャ呼び出し（`call_mcp_tool` / `read_mcp_resource` / `read_resource` / `list_mcp_resources` / `list_resources` のサーバー名引数）、二重アンダースコア形式（`mcp__<server>__<tool>`）、単一アンダースコア形式（`mcp_<server>_<tool>`）に対応します。単一アンダースコア形式でサーバー名に `_` を含む場合は、`mcp_config.json` の定義名を境界解決の補助ヒントとして利用します。
- **`skill:[...]`**:
  - `skills/<name>/` 配下の読込をスキル名単位で集約表示します（新しい順・重複排除）。
- **追加読込分**:
  - `transcript.jsonl` 内の `read_file` / `view_file` / `read` 呼び出しから、ワークスペース内のファイルを新しい順・重複排除で表示します。コンパクション発生時は履歴をリセットします。
  - 既定では `.md` / `.markdown` のみを対象とし、ラベルは `MD`（縦線位置は `CTX` 行と揃えて表示）を使用します。
  - `context.includeNonMarkdown: true` のときは Markdown 以外のファイルも対象とし、追加読込行のラベルを `FILE`（縦線位置は `CTX` 行と揃えて表示）に切り替えます。
- **行数制限と折り返し**:
  - `context.maxLines` でコンテキスト表示全体（`CTX` 行を含む）の最大行数を指定できます（既定: `2`）。
  - `0` を指定すると行数制限を解除し、溢れた分も含めて全件折り返し表示します。
  - 折り返した継続行は区切り線付きインデント（例: `       │ file3.ts, file4.ts`）で整列し、最終許可行から溢れた分のみ `+N` で残余件数を示します。
- **除外対象**:
  - ルールでもスキルでもないワークスペース外のファイル（`brain/.../scratch/` など）は表示しません。

### 設定ファイル（JSON）

コンテキスト表示の挙動は JSON 設定ファイルで変更できます。以下の優先順で最初に見つかったファイルを読み込みます（未配置または破損時は既定値を使用します）。

1. 環境変数 `AGY_STATUS_CONFIG` で指定したパス
2. リポジトリ直下の `config.json`（`.gitignore` 対象。`config.example.json` をコピーして利用できます）
3. `~/.gemini/antigravity-cli/agy-mods.json`
4. `~/.gemini/agy-mods.json`

```json
{
  "context": {
    "maxLines": 2,
    "includeNonMarkdown": false,
    "showEmpty": false
  }
}
```

- `context.maxLines`: コンテキスト表示全体の最大行数（`0` で全件表示、既定 `2`）。
- `context.includeNonMarkdown`: `true` にすると Markdown 以外のワークスペース内読込ファイルも表示し、追加読込行のラベルを `FILE` に切り替えます（既定 `false`）。
- `context.showEmpty`: `true` にすると 0 件時にも空行（`CTX  0`）を表示します（既定 `false`。環境変数 `AGY_STATUS_SHOW_EMPTY_MD=1` も後方互換で動作します）。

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
config.example.json    # JSON 設定ファイルの雛形
bin/
  statusline.mjs       # statusLine コマンドのエントリポイント (stdin JSON -> stdout ANSI)
  title.mjs            # title コマンドのエントリポイント (stdin JSON -> stdout プレーンテキスト)
lib/
  config.mjs           # JSON 設定ファイルの探索・読み込み・正規化
  stdin.mjs            # 標準入力ストリームからの JSON ペイロード読み取り
  format.mjs           # ANSI 装飾・全角対応の表示幅計算・切り詰め・数値/時刻整形
  git.mjs              # .git/HEAD 直接読込によるブランチ取得
  title-bar.mjs        # セッション名・フォルダ・ブランチの整形
  token-limit.mjs      # モデル・コンテキスト・クォータのゲージ描画
  context-files.mjs    # ルール検出・transcript.jsonl 抽出（読込/MCP）・エントリ統合・パス整形
  context-lines.mjs    # ctx/mcp/skill/追加読込ファイルの複数行・幅制限付きレイアウト描画
  render.mjs           # statusLine / title 全体の組み立て
tests/
  *.test.mjs           # Node.js 標準 test runner によるユニットテスト
.agents/plugins/dummy-mcp/
  plugin.json          # 動作確認用ダミー MCP プラグイン定義
  mcp_config.json      # プラグイン同梱 MCP 設定（${PLUGIN_ROOT} 参照）
  server.mjs           # ゼロ依存の最小ダミー MCP サーバー（ping ツール）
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
