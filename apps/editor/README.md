# editor.log.aomona.me

`log.aomona.me` と共通パッケージ（`@log/shared`：`packages/shared/src/styles/article-content.css` / `site-theme.css`）を直接参照してデザインを同期させた、GitHub 連携型の記事エディターです。Cloudflare Workers 上に独立サイト（Worker 名: `log-editor`）としてデプロイされます。

## 主な機能

- **GitHub OAuth 認証**: 許可された単一アカウント（デフォルト `GITHUB_OWNER` = `aomona`）のみログイン可能。トークンは AES-256-GCM で暗号化した `HttpOnly` Cookie に保存されます。
- **記事ごとのブランチ運用**: 下書き保存時に `article/<slug>` ブランチを `main` から自動作成し、`apps/web/pages/articles/<slug>.md` をコミットします。
- **AI コミットメッセージ自動生成**: OpenAI（互換 API 含む）/ Anthropic / Gemini に対応し、差分に応じた Conventional Commits 形式のコミットメッセージを自動生成します。
- **Pull Request 作成・更新**: `article/<slug> -> main` の Draft PR / Ready PR をエディターから直接作成・更新できます。
- **ハイブリッド編集 + CSS 同期**: ブログ本番と同じ `.void-md` CSS を直接当てた WYSIWYG 編集と、生 Markdown 編集を切り替えられます。編集内容はブラウザの `localStorage` に即時自動保存され、「下書き保存」ボタン（または `Cmd/Ctrl + S`）で GitHub にコミットされます。
- **Cloudflare R2 画像アップロード**: ツールバー・ファイル選択・クリップボード貼り付け（`Cmd/Ctrl + V`）・ドラッグ＆ドロップで画像を Cloudflare R2（`void/storage`）にアップロードし、Markdown 画像として即座に挿入できます（既定配信 URL: `https://editor.log.aomona.me/images/...`、任意の `R2_PUBLIC_URL` にも対応）。

## セットアップ

### 1. GitHub OAuth App の作成

GitHub の **Settings → Developer settings → OAuth Apps → New OAuth App** で以下を設定します。

- **Homepage URL**: `https://editor.log.aomona.me`
- **Authorization callback URL**: `https://editor.log.aomona.me/api/auth/callback`
  - ローカル開発用には別途 `http://localhost:5174/api/auth/callback` の OAuth App を用意すると便利です。

### 2. シークレット設定（Cloudflare Workers 本番）

`apps/editor/` ディレクトリで `void secret put` を実行します。

```sh
cd apps/editor
bun run void secret put GITHUB_CLIENT_ID
bun run void secret put GITHUB_CLIENT_SECRET
bun run void secret put EDITOR_SESSION_SECRET   # ランダムな32文字以上の文字列

# AI コミットメッセージ生成用（例: openai / anthropic / gemini）
bun run void secret put LLM_PROVIDER
bun run void secret put LLM_API_KEY
bun run void secret put LLM_MODEL               # 任意（省略時はプロバイダー既定モデル）
bun run void secret put LLM_BASE_URL            # 任意（OpenAI互換エンドポイント等）
```

### 3. カスタムドメインの割り当て

Cloudflare Dashboard で Worker `log-editor` にカスタムドメイン `editor.log.aomona.me` を追加してください。

### 4. ローカル開発

`apps/editor/.env`（Git 管理外）を作成して開発サーバーを起動します。

```ini
GITHUB_CLIENT_ID=your_local_oauth_client_id
GITHUB_CLIENT_SECRET=your_local_oauth_client_secret
EDITOR_SESSION_SECRET=local-dev-secret-change-me
LLM_PROVIDER=openai
LLM_API_KEY=your_llm_api_key
# LLM_MODEL=gpt-4o-mini
# LLM_BASE_URL=https://openrouter.ai/api/v1
```

```sh
bun install
bun run dev:editor
# → http://localhost:5174
```
