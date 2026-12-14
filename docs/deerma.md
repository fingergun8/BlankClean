# DEERMA X90 Ultra

[Русский](#русский)

## English

This experimental profile targets `deerma.vacuum.a2505`. It builds on Sharkboy-j’s contributions in [PR #3](https://github.com/tbhworld/BlankClean/pull/3) and [PR #4](https://github.com/tbhworld/BlankClean/pull/4). The integrated build has been tested with simulated devices and maps. Hardware verification is still pending.

1. Connect the computer and robot to the same local network. Choose **Xiaomi Home** to sign in by QR and select the robot. With an IP address and miIO token alone, local controls work without a cloud session.
2. Enable map access to load the current floor from Xiaomi Home. Check the dock location, room names and orientation against the phone app before starting a room or zone clean. While cleaning, BlankClean requests a map about every five seconds, even on other tabs. The cloud may return an older position.
3. Open **Dock** to inspect the tanks, bag and tray. **Service** in advanced controls shows schedules, quiet hours, floors and consumables. Some options depend on firmware and on the readings the robot returns.

### Map and rooms

On the 2D and 3D maps, the icons below each room name show the cleaning mode, suction (1–4 bars), water level (1–3 drops), passes (1× or 2×) and route. An arrow means fast, two turns mean standard and four turns mean thorough. A slash means the current mode turns that function off.

Hover over an icon to see its exact setting. Select the icon and choose a new value to save it directly on the map. A checkmark shows the current value. If any room settings are missing, BlankClean asks before filling the gaps by room type. To hide or restore the icons, use **Map style → Cleaning order and settings**.

Open **Map → Edit map**. Saving requires the current saved Xiaomi Home map and an idle robot. Select adjoining rooms to merge them or draw a line across a room to split it.

- **Room settings**. Select a room on the map. Under **Cleaning**, set the mode, suction, water level, passes and route. Switch rooms and save the changes together. If the robot returned incomplete settings, fill in the gaps manually or by room type. Under **Name and type**, save the selected room’s name and icon separately.
- **Cleaning order**. Numbers on the map show the saved order when available. The first tap starts a new sequence. Select all rooms in the order you want and confirm. Tap a room again to remove it and renumber the rest.

Draw carpets, thresholds, virtual walls, no-go zones and no-mop zones on the layers reported by the robot. Drag the white handles to adjust boundaries. **Save to robot** replaces the entire selected layer. BlankClean checks it against a fresh map first.

Confirm one operation at a time. The editor stays open while Xiaomi Home updates the map. If the update is delayed, **Refresh map** fetches the map again without resending the edit. Verify the result in Xiaomi Home before cleaning.

Select **Zone** and draw up to five rectangles in sequence. The undo button removes the most recent one. While cleaning, the 3D view can highlight the rooms or zones reported by the robot. Choose m² or ft² in general settings.

### Service and diagnostics

Service includes a setup guide, room presets and maintenance tips. Review suggested room settings before saving them. Map style lets you show cleaning order and settings or hide room names, carpets and thresholds, and obstacles. Locking a local plan prevents replacement and deletion only in this client.

In **Service**, edit schedules and manage saved floors. Check the floor and names before confirming changes. Deletion and replacement can permanently remove maps. The saved floor list comes from the robot, even when no current map loads. With Xiaomi Home maps enabled, choose a saved floor to reload it. If the robot has no saved maps, use **Tasks → Quick mapping**. A local plan cannot be uploaded.

With Xiaomi Home linked, request messages and firmware information. Map access also enables cleaning history and floor previews without switching floors. Install firmware and manage sharing in Xiaomi Home. The robot downloads voice packs and sends diagnostic logs directly to the manufacturer, only after confirmation. Local network only mode blocks both requests. These additions still need hardware verification.

BIT is for technicians attending the robot. Wheels, brushes or the pump may start. Calibration requires the service instructions and equipment. Confirm entry and one operation separately. Keep the app open until BIT exits. The app requests exit 20 seconds after the command. Check the robot if the connection drops. A missing result does not indicate success.

Xiaomi Home events are experimental. QR sign-in continues to support polling. If you have authorized Xiaomi OAuth access with event subscriptions, create a private JSON file at `~/.config/blankclean/xiaomi-events.json` with `did`, `region`, `app_id` and `access_token`. Restrict access to the process owner and reconnect the robot. Never publish this file or substitute the local miIO token. Renew expired credentials in the file. Check subscription status in the history section.

For an initial check, open the panels without confirming actions. If the floor, boundaries or position look wrong, leave the robot stationary and report the firmware version, OS and affected view. Keep maps, addresses and account information private.

## Русский

Экспериментальный профиль для `deerma.vacuum.a2505` основан на разработках Sharkboy-j из [PR №3](https://github.com/tbhworld/BlankClean/pull/3) и [PR №4](https://github.com/tbhworld/BlankClean/pull/4). Объединённую сборку проверили на симуляторе и тестовых картах. Проверка на настоящем X90 Ultra ещё предстоит.

1. Компьютер и робот должны быть в одной локальной сети. Выберите **Xiaomi Home**, отсканируйте QR-код и выберите робота. Подключение по IP и токену miIO позволяет управлять роботом локально без входа в облако.
2. Разрешите загрузку карты из Xiaomi Home. Перед уборкой комнат или зоны сверьте этаж, расположение станции и ориентацию карты с приложением на телефоне. Во время уборки BlankClean запрашивает карту примерно каждые пять секунд, в том числе на других вкладках. Координаты в облаке могут обновляться с задержкой.
3. В разделе **Станция** можно посмотреть состояние баков, мешка и поддона. В разделе **Расширенное управление → Сервис** доступны расписание, тихие часы, этажи и ресурс расходников. Набор функций зависит от прошивки и показаний робота.

### Карта и комнаты

На картах в 2D и 3D значки под названием комнаты показывают режим уборки, мощность (1–4 полоски), подачу воды (1–3 капли), число проходов (1× или 2×) и маршрут. Стрелка обозначает быстрый маршрут, два поворота — обычный, четыре — тщательный. Перечёркнутый значок означает, что функция выключена в этом режиме.

Наведите указатель на значок, чтобы увидеть точное значение. Нажмите на значок и выберите новое значение. Оно сохранится сразу. Галочка отмечает текущее значение. Если робот передал неполные настройки, BlankClean спросит, заполнить ли пропуски по типу комнат. Скрыть или вернуть значки можно в меню **Вид → Порядок и параметры уборки**.

Откройте **Карта → Редактор**. Для записи нужна текущая сохранённая карта Xiaomi Home и свободный робот. Выберите соседние комнаты для объединения или проведите линию через комнату для разделения.

- **Настройки комнат**. Нажмите на комнату на карте. На вкладке **Уборка** задайте режим, мощность, подачу воды, число проходов и маршрут. Можно перейти к следующей комнате и сохранить изменения для всех сразу. Если робот передал неполные настройки, заполните пропуски вручную или по типу комнат. На вкладке **Имя и тип** отдельно сохраните название и значок выбранной комнаты.
- **Порядок уборки**. Номера на карте показывают сохранённый порядок, если он известен. Первое нажатие начинает новую очередь. Выберите все комнаты по порядку и подтвердите сохранение. Повторное нажатие убирает комнату из очереди и обновляет номера остальных.

На карте можно рисовать ковры, пороги, виртуальные стены, запретные зоны и зоны без влажной уборки, если робот передал соответствующие слои. Потяните за белые точки, чтобы поправить границы. Кнопка **Сохранить на роботе** заменяет выбранный слой целиком. Перед записью BlankClean сверяет его со свежей картой.

Подтверждайте каждую операцию отдельно. Редактор остаётся открытым, пока Xiaomi Home обновляет карту. Если обновление задержалось, кнопка **Обновить карту** повторит загрузку без повторной отправки команды. Перед уборкой проверьте результат в Xiaomi Home.

В режиме **Зона** нарисуйте по очереди до пяти прямоугольников. Кнопка отмены убирает последний. Во время уборки 3D-карта выделяет комнаты или зоны, если робот передаёт их координаты или номера. В общих настройках можно выбрать м² или ft².

### Сервис и диагностика

«Сервис» содержит мастер настройки, рекомендации для комнат и подсказки по уходу. Рекомендации меняют черновик до сохранения. В меню «Вид» можно включить порядок и параметры уборки, скрыть названия комнат, ковры с порогами или препятствия. Блокировка копии плана защищает её от замены и удаления только в этом клиенте.

В разделе **Сервис** можно изменить расписание и управлять сохранёнными этажами. Сверяйте этаж и названия перед подтверждением. Удаление и замена карт необратимы. Список сохранённых этажей читается с робота даже без текущей карты. Для повторной загрузки этажа включите карты Xiaomi Home и выберите сохранённый этаж. Если список пуст, откройте **Задания → Быстро построить карту**. Загрузить локальный план в робот нельзя.

После входа в Xiaomi Home можно запросить сообщения робота и проверить наличие прошивки. При включённой загрузке карт также доступны история уборок и просмотр этажей без переключения. Для установки прошивки и общего доступа используйте Xiaomi Home. Робот сам загружает голосовые пакеты и отправляет диагностические журналы производителю после подтверждения. Режим «Только локальная сеть» блокирует обе команды. Новые функции требуют проверки на реальном устройстве.

Режим BIT предназначен для сервисных специалистов рядом с роботом. Возможны движение колёс и запуск щёток или насоса. Для калибровок нужны сервисная инструкция и оборудование. Подтвердите вход и отдельно одну операцию. Не закрывайте приложение до выхода из BIT. Через 20 секунд после команды приложение запрашивает выход. При потере связи проверьте состояние устройства. Отсутствие результата не означает успех.

Обновление по событиям Xiaomi Home экспериментальное. Обычный вход по QR позволяет продолжать работу с опросом. Если у вас есть собственный разрешённый доступ Xiaomi OAuth с подпиской на события, создайте закрытый JSON-файл `~/.config/blankclean/xiaomi-events.json` с полями `did`, `region`, `app_id` и `access_token`. Ограничьте чтение владельцем процесса, затем переподключите робота. Не публикуйте файл и не используйте локальный токен miIO. При истечении доступа обновите файл. Состояние подписки видно в разделе истории.

Для первой проверки достаточно открыть панели без подтверждения действий. Если этаж, границы или позиция отображаются неверно, не запускайте уборку. В сообщении об ошибке укажите версию прошивки, ОС и название экрана. Не публикуйте карту, адреса и данные аккаунта.
