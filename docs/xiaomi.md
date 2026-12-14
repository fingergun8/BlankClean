# Xiaomi Home control · Beta

Select **Add robot → Xiaomi Home**, use the region of your Xiaomi Home account and approve the QR sign-in on your phone. Select the connection mode before choosing a compatible robot. For an existing QR connection, open **Connection → Control**. The mode is stored with the saved connection. Older saved connections start in Wi-Fi mode. If Wi-Fi is unavailable, choose **My robots → Connect via Xiaomi Home** after the first connection attempt. This saves Cloud mode once the robot responds.

- **Auto** tries the home network first. If a status read fails, BlankClean can switch to Xiaomi Home. During cloud operation it periodically checks whether the local robot is reachable again.
- **Wi-Fi** sends commands and reads status on the home network.
- **Cloud** uses the Xiaomi Home account over the internet, including when away from home. Both devices need internet access.

Cloud control requires a supported standard MIoT profile, a matching numeric device ID and an active Xiaomi Home session. IP and token connections stay local. QR sign-in currently lists vacuums with an available miIO token. Compatibility varies by region, model, firmware and account permissions. If your session expires, scan a new QR code.

Status, cleaning, room and zone commands and settings depend on the profile and reported capabilities. For manual driving and engineering diagnostics, use Wi-Fi. BlankClean does not repeat unconfirmed commands over a second connection. Check the robot status before trying again.

Map downloads have their own switch. **Settings → Privacy → Local network only** blocks both cloud control and map downloads. This also signs out active cloud connections.

## Русский

Откройте **Добавить робота → Xiaomi Home**, выберите регион своего аккаунта и подтвердите вход по QR-коду на телефоне. Выберите режим управления и робота. Для ранее сохранённого входа по QR-коду откройте **Подключение → Управление**. Режим сохраняется вместе с подключением. У старых подключений по умолчанию выбран Wi-Fi. Если он недоступен, после первой попытки подключения откройте **Мои роботы → Войти через Xiaomi Home**. После ответа робота сохранится режим «Облако».

- **Авто** сначала проверяет домашнюю сеть. Если состояние прочитать не удалось, BlankClean может перейти на Xiaomi Home. Затем приложение периодически проверяет, доступен ли робот снова в домашней сети.
- **Wi-Fi** отправляет команды и получает состояние по домашней сети.
- **Облако** использует Xiaomi Home, в том числе вдали от дома. Компьютеру и роботу нужен интернет.

Для управления через облако нужны совместимый стандартный профиль MIoT, совпадающий числовой идентификатор устройства и действующий вход Xiaomi Home. Подключение через IP и токен работает локально. При входе по QR-коду в список попадают пылесосы с доступным токеном miIO. Совместимость зависит от региона, модели, прошивки и прав аккаунта. Если срок сеанса истёк, войдите по QR-коду заново.

Показания, запуск уборки, комнаты, зоны и настройки зависят от профиля и данных робота. Для ручного управления и инженерной диагностики нужен Wi-Fi. BlankClean не повторяет неподтверждённую команду через другой канал. Перед повторной попыткой проверьте состояние робота.

У загрузки карт отдельный переключатель. Режим **Настройки → Конфиденциальность → Только локальная сеть** блокирует управление через облако и загрузку карт, а также завершает активные облачные подключения.
