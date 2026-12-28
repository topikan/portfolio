// src/js/effects/sparks.js
//
// Мерцающие голубые огоньки на фоне страницы ниже первого экрана.
// Canvas «прилипает» к экрану (sticky) внутри блока .below, поэтому огоньки видны
// на всём протяжении страницы, а не только в одном месте. Лёгкий: ~50 частиц, один
// предрисованный спрайт на цвет, пауза при скрытой вкладке и когда блок вне экрана.
// При prefers-reduced-motion рисуется один статичный кадр.

const COLORS = ['47,107,255', '91,140,255', '95,212,255'];

function makeSprite(rgb, size = 32) {
	const c = document.createElement('canvas');
	c.width = c.height = size;
	const g = c.getContext('2d');
	const grad = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
	// Чёткая яркая точка с очень узким ореолом (а не размытое пятно).
	grad.addColorStop(0, 'rgba(255,255,255,1)');
	grad.addColorStop(0.14, `rgba(${rgb},1)`);
	grad.addColorStop(0.3, `rgba(${rgb},0.35)`);
	grad.addColorStop(0.55, `rgba(${rgb},0)`);
	grad.addColorStop(1, `rgba(${rgb},0)`);
	g.fillStyle = grad;
	g.fillRect(0, 0, size, size);
	return c;
}

export function initSparks() {
	const canvas = document.querySelector('[data-sparks]');
	const wrap = document.querySelector('[data-below]');
	if (!canvas || !wrap) return;
	const ctx = canvas.getContext('2d');
	if (!ctx) return;

	const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
	const sprites = COLORS.map((c) => makeSprite(c));
	let w = 0;
	let h = 0;
	let dpr = 1;
	let parts = [];
	let raf = 0;
	let visible = true;

	const make = () => ({
		x: Math.random() * w,
		y: Math.random() * h,
		r: 3 + Math.random() * 4, // размер точки с ореолом, px
		s: Math.floor(Math.random() * sprites.length),
		ph: Math.random() * Math.PI * 2,
		sp: 0.35 + Math.random() * 0.9, // скорость мерцания
		vy: -(0.008 + Math.random() * 0.02), // медленный дрейф вверх, px/мс
		a: 0.55 + Math.random() * 0.45,
	});

	const resize = () => {
		dpr = Math.min(window.devicePixelRatio || 1, 1.5);
		w = canvas.clientWidth;
		h = canvas.clientHeight;
		canvas.width = Math.round(w * dpr);
		canvas.height = Math.round(h * dpr);
		const count = Math.round(Math.min(90, Math.max(30, (w * h) / 17000)));
		parts = Array.from({ length: count }, make);
		draw(0);
	};

	let last = 0;
	function draw(now) {
		const dt = last ? Math.min(now - last, 50) : 0;
		last = now;
		const light = document.documentElement.getAttribute('data-theme') === 'light';
		const k = light ? 0.8 : 1;
		ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
		ctx.clearRect(0, 0, w, h);
		ctx.globalCompositeOperation = light ? 'source-over' : 'lighter';
		const t = now / 1000;
		for (const p of parts) {
			if (!reduced) {
				p.y += p.vy * dt;
				if (p.y < -p.r) {
					p.y = h + p.r;
					p.x = Math.random() * w;
				}
			}
			const base = 0.5 + 0.5 * Math.sin(t * p.sp * 2 + p.ph);
			const tw = reduced ? 0.7 : base * base; // резкие вспышки и паузы — как звёзды
			ctx.globalAlpha = p.a * tw * k;
			const size = p.r * (0.7 + 0.5 * tw);
			ctx.drawImage(sprites[p.s], p.x - size, p.y - size, size * 2, size * 2);
		}
		ctx.globalAlpha = 1;
	}

	const loop = (now) => {
		raf = 0;
		draw(now);
		if (!reduced && visible && !document.hidden) raf = requestAnimationFrame(loop);
	};
	const start = () => {
		if (reduced || raf) return;
		last = 0;
		raf = requestAnimationFrame(loop);
	};

	resize();
	window.addEventListener('resize', resize, { passive: true });
	document.addEventListener('visibilitychange', () => (document.hidden ? cancelAnimationFrame(raf) || (raf = 0) : start()));
	new IntersectionObserver(
		([entry]) => {
			visible = entry.isIntersecting;
			if (visible) start();
		},
		{ threshold: 0 }
	).observe(wrap);
	start();
}
