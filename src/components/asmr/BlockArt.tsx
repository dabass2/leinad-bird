import type { ReactNode } from "react";
import type { PadId } from "#/lib/asmr/pads";

/** Spots scattered evenly but not in rows, the same way every time. */
const scatter = (count: number) =>
	Array.from({ length: count }, (_, i) => ({
		x: ((i + 0.5) * 61.803) % 100,
		y: ((i + 0.5) / count) * 70,
		n: (i * 7) % 5,
	}));

function Keycaps({ cap, side }: { cap: string; side: string }) {
	return [0, 1].flatMap((row) =>
		[0, 1, 2].map((col) => (
			<g
				key={`${row}-${col}`}
				transform={`translate(${6 + col * 30} ${5 + row * 31})`}
			>
				<rect width="28" height="29" rx="5" fill={side} />
				<rect x="3" y="1.5" width="22" height="21" rx="4" fill={cap} />
			</g>
		)),
	);
}

const ART: Record<PadId, ReactNode> = {
	creamy: <Keycaps cap="#fff6ea" side="#e0b893" />,
	clicky: <Keycaps cap="#e4f3ff" side="#4c8cc6" />,
	bubble: [0, 1, 2].flatMap((row) =>
		[0, 1, 2, 3].map((col) => (
			<g
				key={`${row}-${col}`}
				transform={`translate(${(row % 2 ? 20 : 8) + col * 24} ${13 + row * 22})`}
			>
				<circle r="9.5" fill="#a5d3dd" />
				<circle cy="-1.5" r="8" fill="#e6f7fa" />
				<circle cx="-3" cy="-4" r="2" fill="#fff" />
			</g>
		)),
	),
	wood: (
		<g fill="none" stroke="#b47a40" strokeWidth="2">
			<path d="M0 23.5H100M0 47H100" strokeWidth="3" stroke="#93602d" />
			<path d="M0 8Q30 14 60 8T100 10M0 16Q40 12 100 17M0 32Q25 28 40 35T100 31M0 40Q50 44 100 39M0 56Q40 62 100 55M0 63Q30 60 100 64" />
			<ellipse cx="70" cy="35" rx="7" ry="3" />
		</g>
	),
	glass: (
		<g fill="#fff">
			<path d="M0 0H100V70H0ZM6 6V64H94V6Z" fillRule="evenodd" opacity="0.7" />
			<path d="M22 6H40L16 64H6V45ZM50 6H57L33 64H26Z" opacity="0.6" />
		</g>
	),
	ice: (
		<g fill="none" stroke="#8cc6e8" strokeWidth="2">
			<path d="M0 20L28 31L46 0M28 31L36 70M36 52L70 40L100 58M70 40L66 0M70 40L100 22" />
			<path d="M10 24L4 45L33 55M48 47L55 70" strokeWidth="1.2" />
		</g>
	),
	snow: (
		<g fill="#dde9f3">
			<path d="M0 52Q18 40 36 51T72 48T100 53V70H0Z" />
			<ellipse cx="32" cy="24" rx="6" ry="10" transform="rotate(12 32 24)" />
			<ellipse cx="62" cy="31" rx="6" ry="10" transform="rotate(12 62 31)" />
		</g>
	),
	leaves: scatter(16).map(({ x, y, n }, i) => (
		<path
			key={i}
			d="M-11 0Q0-10 11 0Q0 10-11 0ZM-15 0H8"
			fill={["#c9541c", "#f3b54a", "#a8431a", "#e2732a", "#d98f2b"][n]}
			stroke="#8f4312"
			strokeWidth="0.8"
			transform={`translate(${x} ${y}) rotate(${i * 67})`}
		/>
	)),
	gravel: scatter(34).map(({ x, y, n }, i) => (
		<ellipse
			key={i}
			cx={x}
			cy={y}
			rx={6 + n}
			ry={5 + (n % 3)}
			fill={["#8d8a84", "#cfccc5", "#a3a09a", "#76736d", "#dedbd4"][n]}
			stroke="#5a5751"
			strokeWidth="0.8"
		/>
	)),
	sand: (
		<g>
			<path
				d="M0 14Q25 4 50 14T100 14M0 34Q25 24 50 34T100 34M0 54Q25 44 50 54T100 54"
				fill="none"
				stroke="#d6b45f"
				strokeWidth="4"
			/>
			{scatter(40).map(({ x, y, n }, i) => (
				<circle key={i} cx={x} cy={y} r={0.7 + n / 6} fill="#b8923a" />
			))}
		</g>
	),
	slime: (
		<g>
			<path
				d="M0 0H100V38Q92 56 84 40Q76 28 68 46Q60 66 50 46Q42 30 32 42Q22 58 14 42Q8 32 0 42Z"
				fill="#b6f283"
			/>
			<circle cx="22" cy="17" r="6" fill="#dcffbd" />
			<circle cx="38" cy="25" r="3" fill="#dcffbd" />
			<circle cx="74" cy="17" r="4" fill="#dcffbd" />
		</g>
	),
	honey: [0, 1, 2].flatMap((row) =>
		[0, 1, 2, 3, 4].map((col) => (
			<path
				key={`${row}-${col}`}
				d="M0-12L10.5-6V6L0 12L-10.5 6V-6Z"
				fill={(row + col) % 3 ? "#ffd467" : "#e89a0c"}
				stroke="#c77c00"
				strokeWidth="2"
				transform={`translate(${(row % 2 ? 14 : 3) + col * 23} ${14 + row * 20.5})`}
			/>
		)),
	),
	jelly: (
		<g fill="#ffc4da">
			<rect x="9" y="8" width="82" height="54" rx="14" />
			<rect x="17" y="15" width="66" height="40" rx="10" fill="#ff76a8" />
			<rect x="24" y="20" width="26" height="7" rx="3.5" fill="#fff" />
		</g>
	),
	water: (
		<g fill="none" stroke="#a9e0ff" strokeWidth="3">
			<ellipse cx="50" cy="35" rx="10" ry="6" />
			<ellipse cx="50" cy="35" rx="25" ry="15" />
			<ellipse cx="50" cy="35" rx="42" ry="26" opacity="0.6" />
		</g>
	),
	mallow: [0, 1].flatMap((row) =>
		[0, 1, 2].map((col) => (
			<g
				key={`${row}-${col}`}
				transform={`translate(${18 + col * 32} ${19 + row * 32})`}
			>
				<rect x="-14" y="-11" width="28" height="26" rx="9" fill="#f3bccb" />
				<ellipse
					cy="-3"
					rx="14"
					ry="10"
					fill={(row + col) % 2 ? "#ffdbe5" : "#ffffff"}
				/>
			</g>
		)),
	),
	soap: (
		<g>
			{[0, 1, 2, 3].flatMap((row) =>
				[0, 1, 2, 3, 4].map((col) => (
					<rect
						key={`${row}-${col}`}
						x={2 + col * 19.6}
						y={2 + row * 17}
						width="17"
						height="14.5"
						fill={(row * 2 + col) % 5 ? "#e4d8ff" : "#a98fe6"}
					/>
				)),
			)}
		</g>
	),
	chalk: ["#fff5f2", "#ffe08a", "#a9dcf5", "#c8efb0"].map((color, i) => (
		<g key={color} transform={`translate(12 ${12 + i * 15.5}) rotate(-3)`}>
			<rect y="-5" width={i % 2 ? 46 : 76} height="11" rx="3" fill={color} />
			{i % 2 === 1 && (
				<rect x="51" y="-4" width="27" height="11" rx="3" fill={color} />
			)}
		</g>
	)),
	coins: scatter(9).map(({ x, y }, i) => (
		<g key={i} transform={`translate(${x} ${y})`}>
			<ellipse cy="3" rx="15" ry="11" fill="#a87f00" />
			<ellipse rx="15" ry="11" fill="#ffe680" />
			<ellipse rx="10" ry="7" fill="none" stroke="#d1a200" strokeWidth="2" />
		</g>
	)),
	xylophone: ["#ec5b5b", "#f59a3c", "#f2cf3b", "#62bf6b", "#4c9be0"].map(
		(color, i) => (
			<g key={color} transform={`translate(${5 + i * 18.5} ${4 + i * 3})`}>
				<rect width="16" height={62 - i * 6} rx="4" fill={color} />
				<circle cx="8" cy="7" r="2" fill="#fff" />
				<circle cx="8" cy={55 - i * 6} r="2" fill="#fff" />
			</g>
		),
	),
	soda: (
		<g>
			<path
				d="M0 0H100V24Q90 34 78 25Q66 36 54 26Q42 36 30 25Q16 35 0 24Z"
				fill="#f4dcc0"
			/>
			{scatter(26).map(({ x, y, n }, i) => (
				<circle
					key={i}
					cx={x}
					cy={y * 0.6 + 27}
					r={1.4 + n * 0.6}
					fill="#d99a72"
				/>
			))}
		</g>
	),
};

/** What the top of a block is made of. */
export function BlockArt({ id }: { id: PadId }) {
	return (
		<svg
			viewBox="0 0 100 70"
			preserveAspectRatio="xMidYMid slice"
			aria-hidden="true"
			className="block h-full w-full"
		>
			{ART[id]}
		</svg>
	);
}
