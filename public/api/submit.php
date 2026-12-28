<?php
// Приём заявки с сайта: проверка → запись в базу → уведомление в Telegram.
// Заявка сохраняется в любом случае, даже если Telegram не ответил.

declare(strict_types=1);
require __DIR__ . '/lib.php';

header('Content-Type: application/json; charset=utf-8');
header('X-Content-Type-Options: nosniff');

function out(int $code, array $data): void
{
	http_response_code($code);
	echo json_encode($data, JSON_UNESCAPED_UNICODE);
	exit;
}

if (($_SERVER['REQUEST_METHOD'] ?? '') !== 'POST') {
	out(405, ['ok' => false, 'error' => 'method']);
}

// Заявки принимаем только со своего сайта (если браузер прислал Origin).
$origin = (string) ($_SERVER['HTTP_ORIGIN'] ?? '');
if ($origin !== '' && strcasecmp((string) parse_url($origin, PHP_URL_HOST), (string) preg_replace('/:\d+$/', '', (string) ($_SERVER['HTTP_HOST'] ?? ''))) !== 0) {
	out(403, ['ok' => false, 'error' => 'origin']);
}

$in = json_decode((string) file_get_contents('php://input'), true);
if (!is_array($in)) {
	out(400, ['ok' => false, 'error' => 'bad_json']);
}

// Скрытое поле-ловушка для ботов: делаем вид, что всё принято.
if (!empty($in['botcheck'])) {
	out(200, ['ok' => true]);
}

$clip = static fn($v, int $n): string => mb_substr(trim((string) ($v ?? '')), 0, $n);
$name = $clip($in['name'] ?? '', 80);
$contact = $clip($in['contact'] ?? '', 120);
$type = $clip($in['type'] ?? '', 80);
$budget = $clip($in['budget'] ?? '', 80);
$message = $clip($in['message'] ?? '', 2000);
$lang = ($in['lang'] ?? '') === 'en' ? 'en' : 'ru';

if ($message !== '' && mb_strlen($message) < 40) {
	out(422, ['ok' => false, 'error' => 'short']);
}

if ($name === '' || $contact === '' || $message === '' || empty($in['consent'])) {
	out(422, ['ok' => false, 'error' => 'required']);
}

if (too_many('submit', 5, 3600)) {
	out(429, ['ok' => false, 'error' => 'rate']);
}
add_hit('submit');

$pdo = db();
[$senderIp, $senderUa] = sender_tags();
$page = mb_substr((string) parse_url((string) ($_SERVER['HTTP_REFERER'] ?? ''), PHP_URL_PATH), 0, 120);

// Повтор: сколько заявок уже приходило с этого же IP / из этого же браузера.
$st = $pdo->prepare('SELECT COUNT(*) FROM requests WHERE sender_ip = ?');
$st->execute([$senderIp]);
$sameIp = (int) $st->fetchColumn();
$st = $pdo->prepare('SELECT COUNT(*) FROM requests WHERE sender_ua = ?');
$st->execute([$senderUa]);
$sameUa = (int) $st->fetchColumn();

// Автоспам: короткая просьба «напишите в WhatsApp/Макс» с номером телефона вместо описания задачи
// либо повтор с IP, с которого уже приходил спам. Заявка сохраняется (вкладка «Спам»), в Telegram не идёт.
$askMsg = (bool) preg_match('~whats\s*app|ватсап|вацап|вотсап|wa\.me|viber|вайбер|макс|\bmax\b~u', mb_strtolower($message));
$hasPhone = (bool) preg_match('~\+?\d[\d\s()-]{9,}~', $message);
$st = $pdo->prepare("SELECT COUNT(*) FROM requests WHERE sender_ip = ? AND status = 'spam'");
$st->execute([$senderIp]);
$spamIp = (int) $st->fetchColumn();
$randMail = (bool) preg_match('~^[a-z]{8,}@|[a-z]+\.[a-z0-9]{4,6}@~i', $contact);
$condPhrase = (bool) preg_match('~если не (отвеч|получ|дозвон|смогу|возьму)~u', mb_strtolower($message));
// Спам только при сочетании признаков: одна просьба «пишите в WhatsApp» ещё не повод.
$isSpam = ($askMsg && $hasPhone && mb_strlen($message) < 140 && ($randMail || $condPhrase))
	|| ($spamIp > 0 && $askMsg && $hasPhone);
$status = $isSpam ? 'spam' : 'new';

$pdo->prepare('INSERT INTO requests (created_at, name, contact, type, budget, message, lang, status, sender_ip, sender_ua, page) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
	->execute([date('Y-m-d H:i:s'), $name, $contact, $type, $budget, $message, $lang, $status, $senderIp, $senderUa, $page]);
$id = (int) $pdo->lastInsertId();

if ($isSpam) {
	telegram_send("🚫 автоспам #{$id}: " . mb_substr($name, 0, 30) . ' · ' . mb_substr($message, 0, 60), true);
	out(200, ['ok' => true]);
}

// Признаки, на которые стоит обратить внимание (подсказка, а не приговор).
$flags = [];
$all = mb_strtolower($contact . ' ' . $message);
if (preg_match('~whats\s*app|ватсап|вацап|вотсап|wa\.me|viber|вайбер~u', $all)) $flags[] = 'просит уйти в WhatsApp/Viber';
if (mb_strlen($message) < 40) $flags[] = 'задача почти не описана';
if (preg_match('~[a-z]+\.[a-z0-9]{4,6}@~i', $contact)) $flags[] = 'почта со случайным набором символов';
if ($sameIp > 0) $flags[] = "уже {$sameIp} заявок с этого IP";
elseif ($sameUa > 0) $flags[] = "браузер уже встречался ({$sameUa})";

$text = "🆕 Новая заявка #{$id}\n\n"
	. "Имя: {$name}\n"
	. "Контакт: {$contact}\n"
	. "Тип: {$type}\n"
	. "Бюджет: {$budget}\n\n"
	. $message
	. "\n\nОтправитель: ip#{$senderIp} · br#{$senderUa}"
	. ($flags ? "\n⚠️ " . implode('; ', $flags) : '');
if (!empty(cfg()['admin_url'])) {
	$text .= "\n\n" . cfg()['admin_url'];
}
telegram_send($text);

out(200, ['ok' => true]);
