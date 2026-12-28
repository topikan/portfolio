// src/js/sections/works.js
//
// Блок "Работы": рисует сетку карточек проектов.
//
// Работы редактируются в админке: /admin/ → «Редактор сайта». Список по умолчанию
// лежит в src/js/works-data.js. Недостающие до полного ряда клетки — заготовки.

import { t } from '../i18n.js';
import { DEFAULT_WORKS } from '../works-data.js';

// Работы можно менять в админке (Редактор сайта) — тогда список приходит с сервера.
let projects = DEFAULT_WORKS;

const MIN_CARDS = 3; // минимум карточек в сетке
const COLUMNS = 3; // чтобы последний ряд не был неполным
const PLACEHOLDER_TAGS = ['FIGMA', 'HTML', 'SCSS', 'JS'];

function el(tag, className, text) {
	const node = document.createElement(tag);
	if (className) node.className = className;
	if (text !== undefined) node.textContent = text;
	return node;
}

// Берём перевод для текущего языка (или английский, если нет русского).
function pick(field) {
	if (!field) return '';
	if (typeof field === 'string') return field;
	const lang = document.documentElement.getAttribute('lang');
	return field[lang] ?? field.en ?? '';
}

function buildCard(project, index) {
	const isEmpty = !project;
	const card = el('li', `works__card${isEmpty ? ' works__card--empty' : ''}`);

	// Превью
	const thumb = el('div', 'works__thumb');
	if (project?.image) {
		const img = el('img', 'works__image');
		img.src = project.image;
		img.alt = '';
		img.loading = 'lazy';
		thumb.append(img);
	} else {
		const frame = el('div', 'works__thumb-frame');
		frame.setAttribute('aria-hidden', 'true');
		frame.append(el('span', 'works__thumb-plus', '+'));
		thumb.append(frame);
	}
	if (isEmpty) thumb.append(el('span', 'works__chip', t('works.card.soon')));

	// Текст
	const body = el('div', 'works__body');
	body.append(el('span', 'works__number', String(index + 1).padStart(2, '0')));
	body.append(el('h3', 'works__card-title', isEmpty ? t('works.card.title') : pick(project.title)));
	body.append(el('p', 'works__card-desc', isEmpty ? t('works.card.desc') : pick(project.description)));

	const tags = el('p', 'works__tags');
	tags.textContent = (project?.tags?.length ? project.tags : PLACEHOLDER_TAGS)
		.join(' \u2022 ')
		.toUpperCase();
	body.append(tags);

	// Ссылки: на проект и (необязательно) на видео-презентацию
	const links = el('div', 'works__links');
	const makeLink = (href, text) => {
		if (!href) {
			const dead = el('span', 'works__link works__link--disabled', text);
			dead.setAttribute('aria-disabled', 'true');
			return dead;
		}
		const link = el('a', 'works__link', text);
		link.href = href;
		link.target = '_blank';
		link.rel = 'noopener noreferrer';
		return link;
	};
	links.append(makeLink(project?.url, `${t('works.card.cta')} \u2197`));
	if (project?.video) {
		const v = makeLink(project.video, `${t('works.card.video')} \u25B6`);
		v.dataset.video = project.video;
		links.append(v);
	}
	body.append(links);

	card.append(thumb, body);
	return card;
}

function render() {
	const grid = document.querySelector('[data-works-grid]');
	if (!grid) return;
	const total = Math.max(MIN_CARDS, Math.ceil(projects.length / COLUMNS) * COLUMNS);
	const cards = Array.from({ length: total }, (_, i) => buildCard(projects[i], i));
	grid.replaceChildren(...cards);
}

export function setWorks(list) {
	if (Array.isArray(list)) projects = list;
	render();
}

export function initWorks() {
	render();
	// Язык сменился — перерисовываем тексты карточек.
	document.addEventListener('langchange', render);
}


// ─── Видео во всплывающем окне ───
// YouTube открывается через youtube-nocookie (без cookie до нажатия play), Rutube — через его embed.
// Если ссылка с другого сервиса, остаётся обычная ссылка в новой вкладке.
function embedUrl(raw) {
	try {
		const u = new URL(raw);
		const host = u.hostname.replace(/^www\./, '');
		let id = '';
		if (host === 'youtu.be') id = u.pathname.slice(1);
		else if (host.endsWith('youtube.com')) {
			id = u.searchParams.get('v') || (u.pathname.match(/^\/(?:shorts|embed|live)\/([\w-]{6,})/) || [])[1] || '';
		}
		if (/^[\w-]{6,20}$/.test(id)) return `https://www.youtube-nocookie.com/embed/${id}?autoplay=1&rel=0`;
		if (host === 'rutube.ru') {
			const m = u.pathname.match(/\/(?:video|play\/embed)\/([a-f0-9]{16,})/i);
			if (m) return `https://rutube.ru/play/embed/${m[1]}`;
		}
	} catch {
		/* не ссылка */
	}
	return '';
}

export function initVideoModal() {
	const dialog = document.querySelector('[data-video-modal]');
	const frame = document.querySelector('[data-video-frame]');
	if (!dialog || !frame || typeof dialog.showModal !== 'function') return;

	const close = () => {
		if (dialog.open) dialog.close();
	};
	dialog.addEventListener('close', () => {
		frame.replaceChildren();
	});
	dialog.addEventListener('click', (event) => {
		if (event.target === dialog) close(); // клик по затемнению
	});
	dialog.querySelector('[data-video-close]')?.addEventListener('click', close);

	document.addEventListener('click', (event) => {
		const link = event.target.closest('a[data-video]');
		if (!link) return;
		const src = embedUrl(link.dataset.video);
		if (!src) return; // другой сервис — обычный переход по ссылке
		event.preventDefault();
		const iframe = document.createElement('iframe');
		iframe.src = src;
		iframe.title = link.closest('.works__card')?.querySelector('.works__card-title')?.textContent || 'Video';
		iframe.allow = 'autoplay; encrypted-media; picture-in-picture; fullscreen';
		iframe.allowFullscreen = true;
		iframe.referrerPolicy = 'strict-origin-when-cross-origin';
		frame.replaceChildren(iframe);
		dialog.showModal();
	});
}
