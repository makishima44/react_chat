# After Hours

Клиентский чат на React 19, TypeScript strict и Vite: комнаты, роли, присутствие,
личные диалоги, ru/en, светлая/тёмная темы и PWA. Firebase Auth обслуживает вход
по email/паролю, Firestore — данные и realtime. Собственного сервера нет.

## Разработка

Нужны Node.js 24 LTS, npm; для Firestore Emulator — Java 21+.
Используется `package-lock.json`. `pnpm-lock.yaml` оставлен без перегенерации
и не отражает новые инструменты/исправления зависимостей.

```powershell
npm ci
# Терминал 1: только локальные сервисы, demo-after-hours
npm run firebase:emulators
# Терминал 2: тестовые аккаунты/комната и приложение
npm run firebase:seed
npm run dev:emulator
```

Тестовые аккаунты: `alice@example.test`, `bob@example.test`.
Локальный пароль: `Local-only-123!`. Это открытые фикстуры исключительно эмулятора.
Emulator UI: http://127.0.0.1:4000. URL Vite смотрите в терминале (по умолчанию 3000).
Данные эмуляторов по умолчанию исчезают после остановки.

Для облака скопируйте `.env.example` в `.env` и заполните публичную конфигурацию
Web App проекта `react-chat-b3773`. `npm run dev` использует реальную базу.

```powershell
npm run lint
npm run build
# Остановите ручной экземпляр эмуляторов перед следующей командой:
npm run test:firebase
```

`test:firebase` запускает/останавливает эмуляторы, проверяет Auth, Security Rules
и настоящие Firebase helpers, включая конкурентные операции. Тесты очищают
только локальную Firestore-базу `demo-after-hours`. CI не выполняет деплой.

## Firebase и AI-агент

```powershell
npm run firebase -- --version
npm run firebase -- login:list
npm run firebase -- use
npm run firebase -- firestore:databases:list --project react-chat-b3773
npm run firebase:mcp -- list
npm run firebase:mcp -- call firebase_get_project
npm run firebase:mcp -- schema firestore_query_collection
```

Официальные Firebase Plugin и skills установлены в Codex. `firebase:mcp` —
проверенный терминальный клиент официального MCP для сессий без загруженного
плагина. Доступ зависит от сохранённой Google-авторизации и прав аккаунта.

**Аудит 2026-12-09 обнаружил открытые production-правила Firestore.** Локальные
`firestore.rules` — проверенный прототип, он **не развёрнут**. Комнаты пока являются
общим пространством авторизованных пользователей; старый пароль комнаты не
обеспечивает конфиденциальность. Поиск нового клиента использует `publicProfiles`
без email; старые профили попадают туда при загрузке нового клиента либо через
согласованный backfill.

Полный аудит, модель данных, ограничения и порядок согласованного rollout:
[docs/firebase.md](docs/firebase.md). Инструкции агента: [AGENTS.md](AGENTS.md).
