/**
 * The built-in coloring pages, as SVG markup on an 800x800 page.
 *
 * Shapes are filled white and painted back to front, so nearer shapes hide the
 * lines behind them. Every enclosed area becomes a region you can fill.
 *
 * Saved canvases refer to a picture by id: add new ones freely, but redrawing or
 * removing an existing one changes canvases people have already painted.
 */
export type TPicture = { id: string; name: string; markup: string };

export const PICTURE_VIEWBOX = 800;
const INK = "#2f3432";
const LINE_WIDTH = 6;

/** Draws the markup, then its mirror image across the vertical center line. */
const mirrored = (markup: string) =>
	`${markup}<g transform="translate(800 0) scale(-1 1)">${markup}</g>`;

const range = (count: number) => Array.from({ length: count }, (_, i) => i);
/** Places markup, keeping its lines the same weight whatever the scale. */
const at = (x: number, y: number, markup: string, scale = 1, rotate = 0) =>
	`<g transform="translate(${x} ${y}) rotate(${rotate}) scale(${scale})" stroke-width="${(LINE_WIDTH / scale).toFixed(2)}">${markup}</g>`;
const circle = (cx: number, cy: number, r: number) =>
	`<circle cx="${cx}" cy="${cy}" r="${r}"/>`;
const ellipse = (cx: number, cy: number, rx: number, ry: number, rotate = 0) =>
	`<ellipse cx="${cx}" cy="${cy}" rx="${rx}" ry="${ry}" transform="rotate(${rotate} ${cx} ${cy})"/>`;
const path = (d: string) => `<path d="${d}"/>`;
const line = (d: string) => `<path d="${d}" fill="none"/>`;
const dot = (cx: number, cy: number, r: number) =>
	`<circle cx="${cx}" cy="${cy}" r="${r}" fill="${INK}" stroke="none"/>`;
/** An eye with a catchlight, drawn in solid ink. */
const eye = (cx: number, cy: number, r: number) =>
	`${dot(cx, cy, r)}<circle cx="${cx + r * 0.3}" cy="${cy - r * 0.35}" r="${r * 0.32}" stroke="none"/>`;

/** The same markup repeated around a center point. */
const around = (
	cx: number,
	cy: number,
	count: number,
	markup: string,
	from = 0,
) =>
	range(count)
		.map((i) => at(cx, cy, markup, 1, from + (360 / count) * i))
		.join("");

const star = (cx: number, cy: number, r: number) =>
	`<polygon points="${range(10)
		.map((i) => {
			const radius = i % 2 ? r * 0.48 : r;
			const angle = (Math.PI / 5) * i - Math.PI / 2;
			return `${(cx + radius * Math.cos(angle)).toFixed(1)},${(cy + radius * Math.sin(angle)).toFixed(1)}`;
		})
		.join(" ")}"/>`;

const cloud = (x: number, y: number, scale: number) =>
	at(
		x,
		y,
		path(
			"M-80 30 C-120 30 -122 -18 -82 -20 C-80 -62 -22 -72 -4 -42 C22 -66 66 -48 62 -14 C104 -16 106 30 68 30 Z",
		),
		scale,
	);

const flower = (x: number, y: number, scale: number, petals = 6) =>
	at(
		x,
		y,
		around(0, 0, petals, ellipse(0, -46, 23, 34)) + circle(0, 0, 24),
		scale,
	);

const leaf = (x: number, y: number, scale: number, rotate: number) =>
	at(
		x,
		y,
		`${path("M0 0 C-46 -36 -42 -100 0 -140 C42 -100 46 -36 0 0 Z")}${line("M0 0 L0 -112")}`,
		scale,
		rotate,
	);

const cat = [
	// Rug and wall
	line("M0 640 L800 640"),
	ellipse(400, 690, 330, 70),
	ellipse(400, 690, 270, 48),
	// Tail, body, feet
	path(
		"M560 650 C700 670 742 560 690 480 C672 450 628 470 644 502 C672 566 640 602 556 588 Z",
	),
	line("M690 480 C676 500 660 504 644 502"),
	line("M712 566 C692 566 676 560 664 552"),
	path("M262 690 C222 540 280 430 400 430 C520 430 578 540 538 690 Z"),
	path("M322 690 C296 590 330 510 400 510 C470 510 504 590 478 690 Z"),
	ellipse(318, 688, 62, 32),
	ellipse(482, 688, 62, 32),
	mirrored(line("M298 676 L298 700 M326 674 L326 700")),
	// Head
	mirrored(
		path("M214 300 C186 200 188 130 206 96 C260 112 312 150 340 196 Z") +
			path("M234 256 C218 200 218 162 226 138 C258 152 286 176 302 204 Z"),
	),
	path(
		"M400 172 C540 172 616 250 616 334 C616 430 520 480 400 480 C280 480 184 430 184 334 C184 250 260 172 400 172 Z",
	),
	path("M364 174 C372 216 384 240 400 256 C416 240 428 216 436 174 Z"),
	mirrored(
		path("M187 312 C216 312 240 318 260 330 C240 340 216 346 186 346 Z") +
			circle(312, 326, 38) +
			eye(314, 328, 24) +
			line("M262 404 L150 388 M264 422 L156 434"),
	),
	path("M376 376 L424 376 C424 394 410 404 400 406 C390 404 376 394 376 376 Z"),
	line(
		"M400 406 L400 424 C390 446 358 444 350 424 M400 424 C410 446 442 444 450 424",
	),
	// Collar
	path("M286 462 C350 492 450 492 514 462 L522 492 C450 526 350 526 278 492 Z"),
	circle(400, 524, 28),
	line("M374 520 L426 520 M400 530 L400 542"),
	// Yarn
	circle(142, 640, 72),
	line(
		"M76 612 C110 640 170 650 212 626 M72 650 C112 680 172 680 206 672 M112 576 C100 620 114 680 150 710 M156 570 C150 612 164 660 196 684",
	),
].join("");

const butterfly = [
	mirrored(
		// Upper wing, then lower
		path(
			"M392 372 C340 210 210 96 92 118 C28 132 40 250 84 322 C132 398 280 432 392 414 Z",
		) +
			path(
				"M364 362 C322 246 220 156 128 162 C82 168 92 250 124 298 C164 356 270 388 364 382 Z",
			) +
			line(
				"M364 382 C290 330 200 260 104 174 M364 382 C280 350 200 330 116 284 M364 382 C320 290 270 214 198 172",
			) +
			path(
				"M392 420 C280 428 152 470 132 566 C118 650 196 716 268 684 C344 648 388 540 394 452 Z",
			) +
			path(
				"M368 446 C286 452 194 494 178 566 C170 622 216 660 260 640 C318 610 358 530 368 446 Z",
			) +
			circle(250, 560, 44) +
			circle(250, 560, 20) +
			line("M392 262 C380 190 340 130 296 112") +
			circle(290, 104, 16),
	),
	path(
		"M400 300 C428 300 430 350 424 400 C424 480 416 580 400 624 C384 580 376 480 376 400 C370 350 372 300 400 300 Z",
	),
	line(
		"M377 392 L423 392 M377 436 L423 436 M379 480 L421 480 M383 524 L417 524 M389 568 L411 568",
	),
	circle(400, 280, 36),
	mirrored(eye(386, 276, 8)),
	line("M388 294 C394 302 406 302 412 294"),
	flower(90, 700, 0.8),
	flower(710, 700, 0.8),
	flower(400, 716, 0.62, 5),
	flower(400, 70, 0.62, 5),
].join("");

const rocket = [
	// Moon and planets
	path("M0 640 C200 560 600 560 800 640 L800 800 L0 800 Z"),
	ellipse(150, 690, 60, 22),
	ellipse(620, 670, 48, 16),
	ellipse(500, 748, 74, 24),
	ellipse(300, 760, 40, 14),
	circle(136, 190, 70),
	line("M70 168 C110 190 160 190 202 164 M68 206 C110 230 160 230 204 206"),
	path(
		"M602 172 C530 214 500 250 520 264 C548 282 720 200 744 160 C754 138 720 140 690 150 C720 190 640 230 602 172 Z",
	),
	circle(646, 176, 58),
	path(
		"M592 200 C540 232 516 256 520 264 C548 282 720 200 744 160 C750 146 732 142 703 162 C690 190 620 224 592 200 Z",
	),
	star(300, 100, 34),
	star(90, 400, 30),
	star(706, 400, 38),
	star(520, 70, 24),
	star(220, 340, 20),
	star(660, 540, 22),
	// Flame
	path(
		"M336 556 C300 640 360 660 352 716 C388 700 392 676 400 650 C408 676 412 700 448 716 C440 660 500 640 464 556 Z",
	),
	path("M364 556 C350 606 384 616 400 650 C416 616 450 606 436 556 Z"),
	// Fins, body
	mirrored(
		path("M312 400 C240 430 214 500 226 590 C262 552 300 536 336 534 Z"),
	),
	path("M400 90 C500 180 520 380 472 536 L328 536 C280 380 300 180 400 90 Z"),
	path("M400 90 C440 126 468 176 484 234 L316 234 C332 176 360 126 400 90 Z"),
	circle(400, 320, 58),
	circle(400, 320, 40),
	line("M374 334 L414 292"),
	path("M306 440 L494 440 L486 484 L314 484 Z"),
	path("M340 536 L460 536 L470 566 L330 566 Z"),
	path("M388 484 L412 484 L412 590 L400 606 L388 590 Z"),
].join("");

const fishBody = (stripes: string) =>
	path(
		"M96 0 C150 -66 186 -64 178 -30 C170 -8 170 8 178 30 C186 64 150 66 96 0 Z",
	) +
	path("M-40 -66 C-10 -124 60 -110 76 -46 Z") +
	path("M-20 66 C0 106 44 104 56 54 Z") +
	path("M-130 0 C-90 -92 50 -96 116 0 C50 96 -90 92 -130 0 Z") +
	stripes +
	circle(-78, -16, 18) +
	eye(-80, -16, 10) +
	line("M-122 18 C-108 28 -96 26 -88 18") +
	path("M-4 6 C34 -14 48 24 12 42 C-4 40 -10 22 -4 6 Z");

const weed = (x: number, height: number) =>
	at(
		x,
		770,
		path(
			`M-16 0 C-50 ${-height * 0.3} 14 ${-height * 0.5} -20 ${-height * 0.78} C-24 ${-height * 0.9} -8 ${-height} 4 ${-height} C2 ${-height * 0.8} 44 ${-height * 0.5} 18 ${-height * 0.3} C10 ${-height * 0.16} 22 -10 18 0 Z`,
		),
	);

const reef = [
	line(
		"M0 96 C60 66 100 66 160 96 C220 126 260 126 320 96 C380 66 420 66 480 96 C540 126 580 126 640 96 C700 66 740 66 800 96",
	),
	weed(70, 330),
	weed(140, 230),
	weed(724, 380),
	weed(650, 250),
	path(
		"M0 690 C140 640 260 700 400 676 C560 650 660 700 800 668 L800 800 L0 800 Z",
	),
	at(
		270,
		260,
		fishBody(
			line("M-34 -66 C-14 -24 -14 24 -34 64 M30 -58 C48 -20 48 20 30 56"),
		),
		1.15,
	),
	at(
		560,
		420,
		`<g transform="scale(-1 1)">${fishBody(line("M-40 -66 C-20 -24 -20 24 -40 64 M6 -68 C24 -40 26 -20 24 -8 M50 -48 C62 -20 62 20 50 48"))}</g>`,
		0.95,
	),
	at(230, 540, fishBody(line("M-36 -66 C-16 -24 -16 24 -36 64")), 0.72),
	// Bubbles
	circle(88, 210, 18),
	circle(66, 160, 12),
	circle(118, 150, 9),
	circle(720, 330, 18),
	circle(742, 280, 12),
	circle(560, 190, 22),
	circle(598, 150, 13),
	circle(420, 580, 14),
	circle(446, 548, 9),
	// Starfish, shell, pebbles
	at(
		420,
		716,
		around(
			0,
			0,
			5,
			path("M-20 -14 C-14 -40 -10 -66 0 -72 C10 -66 14 -40 20 -14 Z"),
		) + circle(0, 0, 24),
		0.9,
	),
	at(
		580,
		730,
		path(
			"M0 34 C-30 34 -62 6 -58 -20 C-50 -58 50 -58 58 -20 C62 6 30 34 0 34 Z",
		) + line("M0 34 L0 -48 M-8 34 L-34 -40 M8 34 L34 -40"),
	),
	ellipse(270, 744, 40, 22),
	ellipse(214, 758, 28, 16),
	ellipse(700, 752, 34, 18),
].join("");

const pot = [
	line("M0 640 L800 640"),
	// Stems
	line(
		"M400 560 C400 460 400 380 400 270 M390 560 C370 460 300 420 246 380 M410 560 C430 460 500 420 554 380 M384 560 C340 500 250 510 176 520 M416 560 C460 500 550 510 624 520",
	),
	leaf(400, 480, 0.7, -52),
	leaf(400, 450, 0.7, 52),
	leaf(310, 430, 0.6, 12),
	leaf(490, 430, 0.6, -12),
	leaf(300, 512, 0.55, 150),
	leaf(500, 512, 0.55, 210),
	// Blooms
	at(
		400,
		200,
		around(0, 0, 12, ellipse(0, -92, 24, 46)) +
			around(0, 0, 12, ellipse(0, -66, 18, 34), 15) +
			circle(0, 0, 50) +
			circle(0, 0, 28),
	),
	flower(220, 350, 1.35, 7),
	flower(580, 350, 1.35, 7),
	at(
		140,
		520,
		path(
			"M0 40 C-60 40 -66 -20 -50 -62 L-24 -28 L0 -72 L24 -28 L50 -62 C66 -20 60 40 0 40 Z",
		) + line("M-24 -28 C-26 0 -16 26 0 40 M24 -28 C26 0 16 26 0 40"),
		1.05,
		-20,
	),
	at(
		660,
		520,
		path(
			"M0 40 C-60 40 -66 -20 -50 -62 L-24 -28 L0 -72 L24 -28 L50 -62 C66 -20 60 40 0 40 Z",
		) + line("M-24 -28 C-26 0 -16 26 0 40 M24 -28 C26 0 16 26 0 40"),
		1.05,
		20,
	),
	// Pot
	path("M284 590 L516 590 L484 752 L316 752 Z"),
	path("M297 652 L332 682 L366 652 L400 682 L434 652 L468 682 L503 652"),
	path("M264 546 L536 546 L526 600 L274 600 Z"),
].join("");

const dinosaur = [
	circle(660, 130, 62),
	around(660, 130, 10, path("M-14 -78 L14 -78 L0 -114 Z")),
	cloud(180, 120, 0.9),
	cloud(440, 90, 0.7),
	path("M-10 610 C180 560 560 570 810 610 L810 810 L-10 810 Z"),
	// Back plates
	...[
		[258, 330, -44],
		[312, 274, -26],
		[384, 246, -8],
		[458, 262, 12],
		[522, 312, 32],
		[572, 380, 46],
	].map(([x, y, r]) =>
		at(
			x,
			y,
			path("M-36 34 C-34 -10 -14 -44 0 -58 C14 -44 34 -10 36 34 Z"),
			1,
			r,
		),
	),
	// Far legs
	path("M296 520 L292 650 C292 664 356 664 356 650 L364 520 Z"),
	path("M476 520 L480 650 C480 664 544 664 544 650 L548 520 Z"),
	// Body with head and tail in one outline
	path(
		"M70 408 C64 352 120 326 172 340 C206 350 222 356 248 336 C330 262 470 262 556 352 C612 412 670 470 756 456 C730 530 620 548 556 520 C500 586 320 590 252 500 C226 478 196 478 160 480 C104 480 74 452 70 408 Z",
	),
	path(
		"M252 500 C320 590 500 586 556 520 C500 530 470 500 400 502 C340 504 300 520 252 500 Z",
	),
	path("M232 510 L222 664 C222 682 300 682 300 664 L318 540 Z"),
	path("M506 530 L532 664 C532 682 610 682 610 664 L584 500 Z"),
	line(
		"M242 674 L242 660 M262 676 L262 660 M282 674 L282 660 M552 674 L552 660 M572 676 L572 660 M592 674 L592 660",
	),
	circle(142, 386, 20),
	eye(140, 388, 12),
	line("M78 432 C110 452 140 452 164 436"),
	dot(88, 392, 5),
	circle(350, 380, 26),
	circle(430, 350, 20),
	circle(470, 424, 28),
	circle(394, 446, 18),
	circle(548, 440, 18),
	flower(120, 720, 0.6, 5),
	flower(690, 716, 0.7, 5),
	flower(410, 740, 0.55, 5),
].join("");

const cupcake = [
	ellipse(400, 712, 280, 44),
	ellipse(400, 704, 210, 26),
	path("M232 462 L568 462 L516 700 C470 716 330 716 284 700 Z"),
	line(
		"M288 470 L324 708 M344 470 L362 712 M400 470 L400 712 M456 470 L438 712 M512 470 L476 708",
	),
	path(
		"M212 470 C160 440 180 370 240 372 C250 350 550 350 560 372 C620 370 640 440 588 470 C560 500 530 476 506 474 C480 504 440 500 424 476 C400 504 360 502 346 476 C320 504 280 500 266 474 C248 488 228 484 212 470 Z",
	),
	path(
		"M254 378 C204 350 226 284 288 290 C310 270 490 270 512 290 C574 284 596 350 546 378 C480 404 320 404 254 378 Z",
	),
	path(
		"M304 296 C266 268 288 214 340 220 C360 206 440 206 460 220 C512 214 534 268 496 296 C450 316 350 316 304 296 Z",
	),
	path(
		"M348 226 C330 196 366 168 400 142 C434 168 470 196 452 226 C430 242 370 242 348 226 Z",
	),
	line("M414 100 C420 70 446 48 476 42"),
	circle(400, 128, 40),
	line("M380 116 C384 106 392 102 400 102"),
	...[
		[290, 340, 20],
		[360, 352, -40],
		[436, 336, 60],
		[506, 344, -20],
		[366, 268, 30],
		[440, 270, -50],
		[238, 424, -30],
		[316, 432, 50],
		[400, 426, 10],
		[482, 434, -40],
		[560, 420, 30],
	].map(([x, y, r]) =>
		at(x, y, '<rect x="-16" y="-7" width="32" height="14" rx="7"/>', 1, r),
	),
	star(110, 200, 44),
	star(690, 200, 44),
	star(96, 470, 30),
	star(704, 470, 30),
	at(150, 330, path("M0 26 C-50 -6 -30 -44 0 -20 C30 -44 50 -6 0 26 Z")),
	at(650, 330, path("M0 26 C-50 -6 -30 -44 0 -20 C30 -44 50 -6 0 26 Z")),
].join("");

const balloon = [
	path("M-10 640 L150 470 L250 570 L390 430 L560 600 L660 500 L810 640 Z"),
	path("M390 430 L334 486 L366 506 L394 484 L426 508 L448 488 Z"),
	path("M150 470 L108 514 L142 526 L166 510 L190 510 Z"),
	path(
		"M-10 640 C150 560 300 640 440 620 C600 590 700 600 810 640 L810 810 L-10 810 Z",
	),
	path("M-10 720 C200 650 420 760 810 690 L810 810 L-10 810 Z"),
	cloud(130, 180, 0.95),
	cloud(690, 330, 0.8),
	cloud(120, 380, 0.6),
	circle(690, 120, 56),
	// Envelope, ropes and basket
	line("M340 446 L366 540 M460 446 L434 540 M400 460 L400 540"),
	path(
		"M400 60 C540 60 600 160 590 250 C580 340 500 400 466 452 L334 452 C300 400 220 340 210 250 C200 160 260 60 400 60 Z",
	),
	path(
		"M400 60 C330 90 300 170 306 250 C312 340 350 400 368 452 L432 452 C450 400 488 340 494 250 C500 170 470 90 400 60 Z",
	),
	path(
		"M400 60 C372 100 360 170 362 250 C364 340 386 400 390 452 L410 452 C414 400 436 340 438 250 C440 170 428 100 400 60 Z",
	),
	line(
		"M210 236 C240 276 280 276 304 236 C322 270 346 270 362 236 C376 266 424 266 438 236 C454 270 478 270 496 236 C520 276 560 276 590 236",
	),
	path("M326 446 L474 446 L468 474 L332 474 Z"),
	path("M352 540 L448 540 L438 612 L362 612 Z"),
	line("M357 576 L443 576 M384 550 L386 612 M416 550 L414 612"),
	path("M344 530 L456 530 L456 550 L344 550 Z"),
	// Trees
	...[
		[90, 720, 1],
		[160, 744, 0.75],
		[640, 716, 1],
		[716, 736, 0.8],
	].map(([x, y, s]) =>
		at(
			x,
			y,
			path("M-10 0 L10 0 L10 36 L-10 36 Z") +
				path("M-46 4 L46 4 L0 -60 Z") +
				path("M-36 -36 L36 -36 L0 -92 Z"),
			s,
		),
	),
].join("");

const owl = [
	circle(620, 150, 84),
	circle(596, 130, 16),
	circle(646, 176, 22),
	circle(650, 118, 10),
	star(120, 120, 34),
	star(230, 70, 20),
	star(96, 290, 22),
	star(724, 330, 26),
	// Branch
	path("M0 640 C200 610 560 650 800 600 L800 654 C560 706 200 668 0 700 Z"),
	leaf(110, 640, 0.75, -30),
	leaf(160, 640, 0.65, 24),
	leaf(670, 620, 0.75, 20),
	leaf(710, 660, 0.7, 150),
	leaf(90, 690, 0.65, 200),
	// Body
	path(
		"M400 200 C560 200 600 340 586 460 C576 580 500 660 400 660 C300 660 224 580 214 460 C200 340 240 200 400 200 Z",
	),
	path(
		"M400 370 C500 370 520 450 508 520 C496 600 450 640 400 640 C350 640 304 600 292 520 C280 450 300 370 400 370 Z",
	),
	line(
		"M300 470 C316 500 350 500 366 470 C382 500 418 500 434 470 C450 500 484 500 500 470 M296 526 C316 556 340 556 358 528 C376 556 424 556 442 528 C460 556 484 556 504 526 M322 584 C338 606 358 606 372 584 C384 606 416 606 428 584 C442 606 462 606 478 584",
	),
	mirrored(
		path("M216 400 C176 470 190 570 264 616 C304 560 296 470 244 392 Z") +
			line(
				"M204 480 C232 500 264 500 288 482 M214 540 C236 556 262 556 284 544",
			) +
			// Ear tuft and eye
			path("M232 270 C206 220 200 176 210 146 C262 160 310 184 344 212 Z") +
			circle(322, 316, 78) +
			circle(322, 316, 52) +
			eye(326, 318, 32) +
			path(
				"M334 636 C326 676 344 690 354 676 C360 694 378 692 380 676 C396 686 402 664 392 636 Z",
			),
	),
	path(
		"M370 344 C380 332 420 332 430 344 C428 378 412 398 400 406 C388 398 372 378 370 344 Z",
	),
].join("");

const cottage = [
	circle(130, 130, 56),
	around(130, 130, 12, path("M-9 -72 L9 -72 L0 -100 Z")),
	cloud(360, 110, 0.8),
	cloud(660, 170, 0.95),
	path(
		"M-10 520 C100 400 220 420 330 500 C470 380 640 390 810 500 L810 620 L-10 620 Z",
	),
	path("M-10 580 C200 520 600 520 810 580 L810 810 L-10 810 Z"),
	// Tree
	path("M98 610 C110 540 104 480 100 440 L144 440 C140 480 136 540 150 610 Z"),
	path(
		"M122 470 C50 490 10 430 44 382 C20 320 70 276 116 296 C160 260 226 300 206 358 C240 410 200 480 122 470 Z",
	),
	circle(90, 372, 14),
	circle(150, 342, 14),
	circle(140, 420, 14),
	// House
	path("M540 250 L540 170 L590 170 L590 300 Z"),
	path("M530 156 L600 156 L600 184 L530 184 Z"),
	path("M280 360 L620 360 L620 630 L280 630 Z"),
	path("M240 380 L450 206 L660 380 L634 402 L450 250 L266 402 Z"),
	circle(450, 322, 30),
	line("M420 322 L480 322 M450 292 L450 352"),
	path("M408 630 L408 500 C408 440 492 440 492 500 L492 630 Z"),
	path("M424 536 L424 500 C424 460 476 460 476 500 L476 536 Z"),
	circle(474, 576, 7),
	...[308, 524].map(
		(x) =>
			path(`M${x} 440 L${x + 72} 440 L${x + 72} 520 L${x} 520 Z`) +
			line(`M${x + 36} 440 L${x + 36} 520 M${x} 480 L${x + 72} 480`) +
			path(`M${x - 8} 520 L${x + 80} 520 L${x + 74} 550 L${x - 2} 550 Z`),
	),
	path(
		"M404 630 L496 630 C500 700 560 740 600 810 L330 810 C400 740 404 700 404 630 Z",
	),
	// Fence
	...[660, 706, 752].map((x) =>
		path(`M${x} 690 L${x} 590 L${x + 15} 570 L${x + 30} 590 L${x + 30} 690 Z`),
	),
	flower(80, 700, 0.75),
	flower(190, 740, 0.7, 5),
	flower(270, 680, 0.55, 5),
	flower(660, 748, 0.62, 5),
	flower(744, 750, 0.6),
].join("");

const turtle = [
	line(
		"M0 180 C80 150 130 150 200 180 C270 210 330 210 400 180 C470 150 530 150 600 180 C670 210 730 210 800 180",
	),
	path("M676 460 C740 450 764 470 780 500 C740 520 700 516 670 500 Z"),
	path("M250 520 C190 560 150 640 176 700 C240 700 320 630 350 570 Z"),
	path("M520 560 C540 630 600 690 662 690 C676 630 640 560 600 520 Z"),
	line(
		"M210 610 C230 620 246 630 254 644 M196 650 C212 656 222 664 228 676 M606 570 C592 584 584 600 584 616 M640 616 C624 626 616 640 616 656",
	),
	// Head
	path(
		"M236 474 C190 500 130 486 98 450 C70 412 84 350 136 342 C190 336 220 380 262 400 Z",
	),
	circle(134, 398, 20),
	eye(132, 400, 12),
	line("M96 444 C112 456 130 456 146 446"),
	circle(186, 440, 11),
	circle(196, 404, 8),
	// Shell
	path(
		"M206 500 C200 340 310 236 452 236 C596 236 690 340 700 480 C704 520 670 540 630 548 C500 572 380 572 270 552 C230 544 208 530 206 500 Z",
	),
	path(
		"M250 484 C250 370 340 282 452 282 C566 282 646 366 656 470 C658 492 630 500 604 506 C500 524 380 524 292 510 C262 504 250 500 250 484 Z",
	),
	path("M394 342 L510 342 L552 414 L510 484 L394 484 L352 414 Z"),
	line(
		"M394 342 L364 298 M510 342 L542 298 M552 414 L650 432 M352 414 L254 442 M394 484 L382 518 M510 484 L524 518",
	),
	path("M420 380 L484 380 L508 414 L484 448 L420 448 L396 414 Z"),
	circle(80, 280, 16),
	circle(60, 236, 10),
	circle(104, 230, 7),
	circle(730, 330, 20),
	circle(758, 284, 12),
	weed(60, 200),
	weed(740, 170),
	path("M0 740 C200 700 560 780 800 730 L800 800 L0 800 Z"),
].join("");

const mandala = [
	circle(400, 400, 372),
	around(
		400,
		400,
		16,
		path("M0 -368 C-58 -340 -62 -290 0 -262 C62 -290 58 -340 0 -368 Z"),
	),
	around(400, 400, 16, circle(0, -316, 18)),
	around(400, 400, 16, circle(0, -346, 13), 11.25),
	circle(400, 400, 272),
	around(
		400,
		400,
		12,
		path("M0 -268 C-54 -220 -58 -170 0 -120 C58 -170 54 -220 0 -268 Z"),
	),
	around(
		400,
		400,
		12,
		path("M0 -240 C-28 -210 -30 -176 0 -146 C30 -176 28 -210 0 -240 Z"),
	),
	around(400, 400, 12, circle(0, -240, 15), 15),
	circle(400, 400, 150),
	around(
		400,
		400,
		8,
		path("M0 -146 C-46 -116 -44 -76 0 -40 C44 -76 46 -116 0 -146 Z"),
	),
	around(400, 400, 8, circle(0, -98, 14)),
	circle(400, 400, 52),
	around(400, 400, 8, ellipse(0, -30, 9, 17)),
	circle(400, 400, 16),
].join("");

export const PICTURES: TPicture[] = [
	{ id: "cat", name: "Cat and yarn", markup: cat },
	{ id: "butterfly", name: "Butterfly", markup: butterfly },
	{ id: "reef", name: "Under the sea", markup: reef },
	{ id: "rocket", name: "Rocket", markup: rocket },
	{ id: "dinosaur", name: "Dinosaur", markup: dinosaur },
	{ id: "owl", name: "Night owl", markup: owl },
	{ id: "flowerpot", name: "Flower pot", markup: pot },
	{ id: "cupcake", name: "Cupcake", markup: cupcake },
	{ id: "balloon", name: "Hot air balloon", markup: balloon },
	{ id: "turtle", name: "Sea turtle", markup: turtle },
	{ id: "cottage", name: "Cottage", markup: cottage },
	{ id: "mandala", name: "Mandala", markup: mandala },
];

export const getPicture = (id: string | undefined) =>
	PICTURES.find((picture) => picture.id === id);

export const pictureSvg = (picture: TPicture, size: number) =>
	`<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${PICTURE_VIEWBOX} ${PICTURE_VIEWBOX}"><g fill="#fff" stroke="${INK}" stroke-width="${LINE_WIDTH}" stroke-linejoin="round" stroke-linecap="round">${picture.markup}</g></svg>`;

export const svgDataUrl = (svg: string) =>
	`data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
