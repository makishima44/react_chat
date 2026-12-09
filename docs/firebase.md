# Firebase: архитектура, аудит и эксплуатация

Проверено 2026-12-09. Это состояние checkout и облака на дату аудита,
а не обещание бессрочной авторизации или автоматически применённых изменений.

## Архитектура и окружения

After Hours — CSR-приложение React 19 / TypeScript strict / Vite. Auth SDK
управляет сессией и обновлением токенов. Firestore SDK обращается к данным
непосредственно с клиента. Доступ защищают Security Rules; route guards и
кнопки ролей обеспечивают только UI. Собственного API-сервера и Admin SDK нет.
Логика страниц — `pages/*/model`, типы — `entities`, общие операции —
`shared/api/firebase`. Redux-store не подключён. Аватары — локальные assets;
загрузок файлов в Storage нет. PWA кэширует оболочку и шрифты; persistent
кэш приватных Firestore-данных не включён.

| Окружение | Project ID | Статус |
| --- | --- | --- |
| Облако / production | `react-chat-b3773` | Проект и Web App подтверждены; все 6 полей `.env` совпали с SDK config |
| Локальное | `demo-after-hours` | Auth + Firestore Emulator проверены; `.env.emulator` содержит фиктивные значения |
| Staging | — | Не создан; для текущих проверок достаточно эмуляторов |

`.firebaserc`: aliases `default`, `production`, `emulator`. `default` указывает
на реальное облако: проверять контекст и явно передавать `--project
react-chat-b3773` в облачных командах. Команды эмуляторов всегда используют
`--project demo-after-hours`. Клиент отклоняет demo-ID без эмуляторов и включение
эмуляторов в production build. HMR не создаёт повторные SDK instances/connections.

## Фактическая инфраструктура

| Сервис | Наблюдение / использование | Статус |
| --- | --- | --- |
| Authentication | Email/password включён; других default IdP нет; improved email privacy включена, MFA выключена. Default Auth listing вернул 0 пользователей | Конфигурация прочитана; production-вход/регистрация не проверялись |
| Firestore | `(default)`, Standard, Native mode, `nam5`, realtime, free tier | Настроено и проверено чтение |
| Security Rules | Облачный catch-all разрешает `read, write: if true` | **Критическая уязвимость, в облаке не исправлена** |
| Индексы | `messages`: `roomId ASC`, `createdAt ASC` | Прочитан и сохранён локально |
| Backups | PITR/delete protection выключены; backups и schedules отсутствуют | Не настроено; тариф не менялся |
| Realtime Database | SDK не используется, API нет в enabled services | Не настроено для приложения; инстансы дополнительно не создавались |
| Storage | API включён, buckets пуст; SDK не импортируется | Не используется |
| Functions | Нет серверного кода/SDK, API нет в enabled services | Не настроено |
| Hosting | Сайт `react-chat-b3773` существует, releases отсутствуют | Приложение туда не развёрнуто |
| App Hosting | API нет в enabled services, сервера нет | Не настроено |
| FCM | API включены, Messaging SDK/токенов клиента нет; уведомления используют browser Notification API | Не интегрирован |
| App Check | Клиента и API в enabled services нет | Не настроено; enforcement не включался |
| Analytics | SDK отсутствует; analyticsDetails возвращает 404 | Связь с GA не подтверждена |
| Crashlytics | API включён, SDK/instrumentation нет | Использование приложением не обнаружено; отчёты не запрашивались |
| Remote Config | Шаблон: 0 parameters, 0 conditions; SDK отсутствует | Пустой, не используется |
| Extensions | Extension-конфигурации и API в enabled services нет | Установка не обнаружена; отдельная инвентаризация ресурсов не выполнялась |
| IAM | Owner и служебные Firebase/Firestore/Auth роли; публичных allUsers/allAuthenticatedUsers bindings нет | Политика прочитана, права не менялись |
| Secret Manager | API нет в enabled services, серверных secrets в приложении нет | Не настроен; список секретов не запрашивался |

Billing Enabled: No по MCP. Включённый API не доказывает наличие ресурсов или
расходов. Исторически включённые BigQuery и другие Google API не отключались.
Денежная оценка без данных трафика/биллинга не выполнялась. Логи работающих
Functions/App Hosting не проверялись: эти компоненты приложения не настроены.
Платные ресурсы и новые cloud-сервисы не активировались.

## Инструменты и постоянный доступ агента

- Проверены Node `24.21.0`, npm `11.19.0`, Codex CLI `0.174.0`.
- Firebase CLI `15.38.1` установлен глобально и закреплён в devDependencies.
  В репозитории использовать `npm run firebase -- <args>`.
- Официальный Firebase Plugin `1.2.0` уже был установлен/включён. Доступны его
  skills basics/auth/firestore/rules creation/auditor и другие workflows.
  Дубликат плагина или постоянного MCP-подключения не создавался.
- Поддержка `codex plugin marketplace add` и `codex plugin add` проверена через
  help установленного CLI. Повторно устанавливать существующий плагин не нужно.
- Плагин содержит stdio MCP `npx -y firebase-tools@latest mcp --dir .`.
  Повреждённая конкретная npx-cache директория переименована в backup;
  последующая проверка `npx -y firebase-tools@latest --version` успешна.
- Официальный сервер проверен MCP handshake/tools-list и реальными вызовами
  project/environment, rules, ограниченных Firestore queries, Auth listing,
  syntax validation и Google documentation search.
- `npm run firebase:mcp -- list | schema <tool> | call <tool> '<JSON>'` —
  терминальный клиент официального сервера для текущей и будущих сессий.
  Его проверенный `firebase_get_project` возвращает правильный проект.
- В текущем чате native Firebase tools не появились. Для загрузки в Codex:
  **полностью закрыть Codex, открыть заново, начать новый чат в этом проекте
  и выбрать `@Firebase`**. Затем снова проверить get_project; установка сама
  по себе не доказывает доступность native tools.
- CLI-авторизация существовала, повторный вход не нужен. Аккаунт определяется
  `login:list`; токены остаются в стандартном пользовательском хранилище вне Git.
  Другой доступный Firebase-проект не исследовался.
- Java Temurin `21.0.13.1` установлена в `%LOCALAPPDATA%/AfterHours/tools`,
  checksum проверен, задан User JAVA_HOME. Launcher читает его и из уже
  открытой Windows-сессии; пути Node/Java передаются дочерним процессам корректно.
- gcloud CLI и Admin SDK не установлены: клиентскому приложению они не нужны.
  GCP metadata/IAM прочитаны с имеющейся авторизацией Firebase CLI; ADC и
  долгоживущие service-account keys не создавались.

Список MCP включает write-операции с документами, индексами и пользователями.
Проверялись необходимые чтения/валидация; это не подтверждает выполненный deploy.
Перед неизвестным вызовом читать его schema. Не выводить целиком Auth config,
экспорты аккаунтов, IAM principals или contents сообщений: ответы могут содержать
административные секреты/PII. Диагностику хранить только в игнорируемой `.firebase`.

При discovery были сетевые таймауты Google endpoints; последующие вызовы успешны.
CLI выдаёт безвредные schema warnings о `google-duration`. Local query tool
однажды вернул `read_time cannot be in the future`; безопасный fallback —
`firestore_list_documents` с bounded pageSize/mask и readTime на 1–2 минуты
в прошлом, максимум 6 знаков долей секунды. Не менять данные/правила ради этого.
Documentation search проверен в отдельном пустом каталоге без активного проекта,
чтобы не включать дополнительные API в production.

## Данные и изменения клиента

| Путь | Назначение и доступ прототипа |
| --- | --- |
| `users/{uid}` | Приватные email/профиль/legacy search fields, доступ владельцу |
| `publicProfiles/{uid}` | Ник/нормализованный ник/avatarId; читают авторизованные, изменяет владелец |
| `rooms/{id}` | Общий каталог, создатель, роли и участники |
| `messages/{id}` | Общая история комнат; пишет участник от своего UID; изменяет автор, удаляет автор/модератор |
| `roomPresence/{roomId_uid}` | Online/typing; пишет соответствующий UID |
| `directChats/{sortedUidPair}` | Два участника, их профили, сводка; читают участники |
| `directChats/{id}/messages/{id}` | История ЛС; читают участники, изменяет/удаляет автор |

В облаке найдены rooms/messages/users/roomPresence/directChats. Выборки ограничены
1–3 документами; это не полный аудит всех документов. Найдена комната без name,
createdAt, createdBy. Её владелец неизвестен: нельзя назначить первого участника
владельцем или удалить документ без согласования. Наличие users-документов
не подтверждает наличие соответствующих Auth accounts.

Синхронизация private/public профилей теперь transaction: гонка bootstrap и
регистрации не меняет createdAt и не теряет avatarId. Каталог без Auth displayName
использует `user-<первые 8 символов UID>`, без fallback на email. Поиск — начало
ника, single-field displayNameLower, limit 20, выдача до 12; email-поиска больше
нет. Старые email в профилях участников ЛС остаются видимы этим участникам;
массовой очистки старых данных не было.
Старый searchPrefixes больше не генерируется: существующее необязательное поле
сохраняется неизменным, новые профили не создают поисковые префиксы email.

Создание детерминированного ЛС — transaction без сброса существующей сводки.
Отправка — batch сообщения и lastMessage*. Edit/delete — transaction со сводкой:
bounded query двух последних документов перед transaction защищён проверкой
parent.updatedAt и повторяется при конфликте. Совместимо со старыми чатами без
нового необязательного lastMessageId. Алгоритм предполагает атомарные операции
во всех активных клиентах: старые клиенты/PWA необходимо обновить при rollout.

Членство/роли комнат используют updateDoc с FieldPath, не воскрешая удалённые
комнаты. Сигнал `roleUpdate: {userId, role}` позволяет rules ограничить изменение
одной чужой роли исходным владельцем. Старым корректным комнатам это поле заранее
не требуется. Legacy-сообщения без userId нельзя редактировать по совпадению имени.

Старый README требовал лишние composite indexes для users и directChats:
реальные queries их не используют. Сортировка списка ЛС выполняется в памяти,
каталог использует один порядок. Сохранён только существующий messages index.
Новые индексы/exemptions в облаке не создавались и не удалялись.

## Безопасность и ограничения

firestore.rules — прототип: закрыт анонимный доступ, private profiles отделены,
ЛС ограничены участниками, защищены UID/createdAt/членство, проверены схемы/размеры.
Эмулятор и официальный syntax validator проверены. Перед широким доступом нужны
review и проверка на реальной legacy-схеме. Это не исчерпывающая гарантия защиты.

1. **Production остаётся открытым до отдельно согласованного rules deploy.**
2. **Пароль комнаты — UI-проверка, не серверная защита.** Пароль читается из
   документа, прямой маршрут обходит UI. Прототип сохраняет существующую модель
   общего lobby и глобальный unread query. Для конфиденциальных комнат нужен
   отдельный admission/access model и соответствующие запросы. Хэш в клиенте
   эту проблему не исправляет; нельзя заявлять приватность текущих комнат.
3. Ownership/roles старой базы могли быть изменены при открытых правилах:
   одна новая rule не восстанавливает историческое доверие.
4. Участники ЛС управляют displayName/сводкой в пределах схемы. UID сообщения
   защищён; server-authoritative presentation/summary требует доверенного backend.
   App Check не заменяет authorization.
5. Нет password reset/email-verification UI, обязательного verified email или
   custom claims. Роли комнат в Firestore. Эти механизмы не отключались.
6. Presence best-effort: beforeunload ненадёжен; после разрыва связи запись
   может остаться online. Нет TTL/heartbeat/onDisconnect/backend rate limits.
7. Edit/delete используют online transactions; offline очередь для них не заявляется.

## Производительность и зависимости

Убран перезапуск rooms-подписки при каждом изменении unreadCounts. Добавлены
обработчики ошибок и очистка данных при смене контекста. Остаются неограниченные
истории комнат/ЛС, каталоги и глобальные messages для unread. Стоимость initial
load растёт с историей. Следующий этап — курсорная пагинация и отдельная модель
unread; произвольный limit обрезал бы текущие поиск/счётчики.
Удаление комнаты читает её сообщения, удаляет batch по 450; операция целиком
не атомарна, presence не очищается, конкурентные отправки требуют отдельного
протокола. Реальные комнаты для проверки не удалялись.

npm audit fix применил совместимые исправления без force/major downgrade.
Итог: 29 advisory entries (8 high, 21 moderate), critical нет; omit=dev: 4 high
(цепочка Firebase/Firestore → Node gRPC). Node advisory не доказывает уязвимость
browser transport, но аудит нельзя назвать чистым. Оставшиеся findings включают
tooling/transitive зависимости. Major upgrade/overrides требуют отдельной
проверки; предлагаемые audit откаты CLI/SDK не применялись. Основной JS chunk
по-прежнему вызывает предупреждение сборки. pnpm-lock.yaml не синхронизирован.

## Проверки и CI

Команды — в README. Ручные эмуляторы и test:firebase используют одни порты:
запускать последовательно. Seed жёстко привязан к localhost/demo-ID, не читает .env.
Runner — Node node:test; rules-unit-testing 4.0.1 совместим с Firebase SDK 11.
API tests bundlят реальные TS helpers через esbuild с изолированной test config.
Они не используют production credentials и очищают только demo Firestore.

Проверены 17 автоматических сценариев: Auth SDK, приватность users/directory,
роли/модерация, авторство/схемы сообщений, presence, членство ЛС, откат batch,
конкурентное создание профиля/ЛС, edit/delete/send со сводкой, legacy-чат без
lastMessageId. Дополнительно lint/build, rules syntax validation, diff checks.
CI workflow создан локально; запуск на GitHub ещё не выполнялся. CI build
использует публичные синтетические значения для компиляции и не публикуется.

Браузер на эмуляторах: два тестовых пользователя, вход/выход, поиск по нику,
ЛС, отправка/edit/reply/delete, сводка получателя, avatar, вступление в комнату
и отправка сообщения, прямой защищённый URL без входа; ru/en, обе темы,
мобильная/десктопная ширина. Это не production E2E, не экранная клавиатура
на реальном телефоне и не проверка установки/обновления PWA.

## Согласованный production rollout

Этот раздел — план, не выполненные облачные изменения. Не запускать общий deploy.

1. Согласовать окно production-изменений, модель публичных/закрытых комнат,
   допустимую доступность старых пользователей в новом каталоге.
2. Получить безопасный snapshot данных и действующих rules/indexes вне Git.
   Способ backup согласовать с учётом Spark/биллинга; не включать платный
   export/PITR/buckets без разрешения.
3. Read-only preflight с пагинацией/бюджетом чтений: поля документов, ownership,
   роли, timestamps/userId, неизвестные поля. Повреждённые комнаты и legacy
   авторов нельзя восстанавливать догадками.
4. Проверить обезличенную legacy-выборку в эмуляторах. users/publicProfiles
   обновляются атомарно при загрузке нового клиента; для спящих аккаунтов можно
   подготовить idempotent backfill из проверенных Auth displayName без email,
   с dry-run/checkpoint и отдельным разрешением на массовую запись.
5. Подготовить согласованный frontend preview. Проверить новые helpers и rules
   вместе, учесть обновление старых клиентов со старой двухшаговой сводкой.
6. После разрешения выполнить точечный rules deploy:
   `npm run firebase -- deploy --only firestore:rules --project react-chat-b3773`.
   Messages index уже существует; перед отдельным indexes deploy сравнить
   облачный список, не удалять чужие индексы. Повторно прочитать активные rules.
7. Frontend развёртывается существующим процессом Vercel; SPA fallback сохранён.
   Отдельно проверить PWA update, Auth, каталог, ЛС, роли и прямые маршруты
   на согласованных данных. Vercel deployment/CI connection не проверялись.
8. Rollback учитывает новую схему/rules. **Не восстанавливать открытые правила.**

## Файлы текущего изменения

- Конфигурация: `.firebaserc`, `firebase.json`, `firestore.rules`,
  `firestore.indexes.json`, `.env.example`, `.env.emulator`, `.gitignore`.
- Инструменты: `package.json`, `package-lock.json`, `eslint.config.js`,
  `scripts/firebase-cli.mjs`, `scripts/firebase-mcp.mjs`, `scripts/firebase-seed.mjs`.
- Тесты/CI: `tests/firebase/api.test.mjs`, `auth.test.mjs`, `security.test.mjs`,
  `.github/workflows/firebase-checks.yml`.
- SDK/API: `src/shared/api/firebase/firebaseConfig.ts`, `syncUserProfile.ts`,
  `directChats.ts`; `src/vite-env.d.ts`; доменные типы user/direct-chat.
- Логика: chat model `useChatMessageActions`, `useChatMessages`,
  `useRoomMembership`, `useRoomPresence`, `useRoomRoleManagement`;
  rooms model `useRoomAccess`, `useRoomsQuery`, `useUserSettings`;
  direct-chat `useDirectChatConversation`, direct-messages `useDirectChatsQuery`.
- UI каталога: `DirectMessagesPage.tsx`, `UserSearchPanel.tsx`,
  `src/shared/model/preferences.tsx` (тексты ru/en).
- Документация: `README.md`, `AGENTS.md`, `docs/firebase.md`,
  `docs/firebase-security-audit.json`.
- Исходные пользовательские правки `chatPage.module.css` и `ChatMessages.tsx`
  сохранены; агент их не редактировал. Диагностика/результаты сборки игнорируются.

## Официальные источники

- [Firebase CLI](https://firebase.google.com/docs/cli)
- [Firebase MCP](https://firebase.google.com/docs/ai-assistance/mcp-server)
- [Agent Skills](https://firebase.google.com/docs/ai-assistance/agent-skills)
- [Skills repository](https://github.com/firebase/agent-skills)
- [Firebase tools](https://github.com/firebase/firebase-tools)
- [Rules: условия и поля](https://firebase.google.com/docs/firestore/security/rules-conditions)
- [Rules и queries](https://firebase.google.com/docs/firestore/security/rules-query)
- [Rules tests](https://firebase.google.com/docs/rules/unit-tests)
- [Firestore Emulator](https://firebase.google.com/docs/emulator-suite/connect_firestore)
- [ADC](https://docs.cloud.google.com/docs/authentication/provide-credentials-adc)
- [Codex MCP](https://developers.openai.com/codex/mcp)
