/** The little blocky person who runs the course. */
export function Runner() {
	return (
		<svg viewBox="0 0 40 60" aria-hidden="true" className="block h-full w-full">
			<ellipse cx="20" cy="56" rx="16" ry="4" fill="#000" opacity="0.25" />
			<g stroke="#20201d" strokeWidth="1.5" strokeLinejoin="round">
				<path d="M11 38H19.5V56H11ZM20.5 38H29V56H20.5Z" fill="#2f4a7a" />
				<path d="M4 20H11V38H4ZM29 20H36V38H29Z" fill="#f3c59b" />
				<path d="M11 20H29V39H11Z" fill="#e2483d" />
				<rect x="12" y="4" width="16" height="15" rx="3" fill="#f3c59b" />
				<path d="M11 9V5Q11 1 16 1H25Q29 1 29 6V9Z" fill="#5b3a22" />
			</g>
			<g fill="#20201d">
				<circle cx="17" cy="12" r="1.3" />
				<circle cx="23" cy="12" r="1.3" />
			</g>
			<path
				d="M17 15Q20 17 23 15"
				fill="none"
				stroke="#20201d"
				strokeWidth="1.2"
				strokeLinecap="round"
			/>
		</svg>
	);
}
