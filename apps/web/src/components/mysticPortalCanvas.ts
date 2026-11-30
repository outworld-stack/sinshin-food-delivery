// All drawing coordinates are relative to the center of this design circle.
const RADIUS = 24
const EMBERS = ['#dc6018', '#fc8b1f', '#ffb832', '#ffdb7b', '#fff1b9']
const ORBITING = 46
const PARTICLE_COUNT = 236

function makeSpark(index: number) {
	const heat = Math.random()
	const phase = Math.random()
	const orbit = index < ORBITING
	const flake = !orbit && index % 6 === 0
	const streak = !orbit && index % 7 === 0
	return {
		orbit,
		flake,
		// Most sparks launch around the entire rim. The four brighter knots
		// shed extra, locally coherent showers as they sweep past.
		cluster: !orbit && index % 3 === 0,
		source: index % 4,
		bearing: index * 2.399963 + (phase - 0.5) * 0.25,
		phase,
		period: 0.34 + Math.random() * 0.82,
		radial: 6 + Math.random() * 20,
		tangent: (7 + Math.random() * 21) * (index % 5 === 0 ? -1 : 1),
		curl: (Math.random() - 0.5) * 20,
		gravity: (index % 5 < 2 ? -1 : 1) * (5 + Math.random() * 18),
		trail: streak ? 0.23 + phase * 0.17 : 0.05 + phase * 0.13,
		width: flake ? 0.8 + heat * 0.85 : 0.56 + heat ** 2 * 1.12,
		color: Math.floor(heat * EMBERS.length),
		generation: -Infinity,
		originX: 0,
		originY: 0,
		vx: 0,
		vy: 0,
		ax: 0,
		ay: 0,
		x: 0,
		y: 0,
		tailX: 0,
		tailY: 0,
		bendX: 0,
		bendY: 0,
		wingX: 0,
		wingY: 0,
	}
}

type Spark = ReturnType<typeof makeSpark>

function fluxAngle(source: number, time: number) {
	return (
		source * 1.59 +
		time * (0.82 + source * 0.13) +
		0.34 * Math.sin(time * 2.1 + source)
	)
}

function launch(p: Spark, born: number, generation: number) {
	const angle = p.cluster
		? fluxAngle(p.source, born) + (p.phase - 0.5) * 0.83
		: p.bearing + born * 0.78 + 0.35 * Math.sin(generation + p.bearing)
	const cos = Math.cos(angle)
	const sin = Math.sin(angle)
	p.generation = generation
	p.originX = RADIUS * cos
	p.originY = RADIUS * sin
	p.vx = p.radial * cos - p.tangent * sin
	p.vy = p.radial * sin + p.tangent * cos
	// Drag bends the tangential discharge. Wind, gravity and buoyancy
	// carry individual grains away from that shared initial direction.
	p.ax = -0.6 * p.vx - sin * p.curl
	p.ay = -0.6 * p.vy + cos * p.curl + p.gravity
}

// Evaluate a slot directly at its age, including the first reduced-motion
// frame. Velocity and acceleration only need recalculating on a new birth.
function updateSparks(sparks: Spark[], time: number) {
	for (const p of sparks) {
		let dx: number
		let dy: number
		let light: number
		if (p.orbit) {
			const angle = p.bearing + time * (1.1 + p.period * 1.4)
			const radius =
				RADIUS + (p.phase - 0.5) * 3.9 + 0.65 * Math.sin(3 * angle + time)
			const cos = Math.cos(angle)
			const sin = Math.sin(angle)
			p.x = radius * cos
			p.y = radius * sin
			dx = -sin
			dy = cos
			const length = 0.65 + 3.1 * p.phase
			p.tailX = p.x - dx * length
			p.tailY = p.y - dy * length
			p.bendX = (p.x + p.tailX) * 0.5
			p.bendY = (p.y + p.tailY) * 0.5
			light = 0.72 + 0.28 * Math.sin(angle * 3 + p.phase)
		} else {
			const flight = time / p.period + p.phase
			const generation = Math.floor(flight)
			const age = flight - generation
			if (generation !== p.generation)
				launch(p, (generation - p.phase) * p.period, generation)
			p.x = p.originX + age * (p.vx + 0.5 * age * p.ax)
			p.y = p.originY + age * (p.vy + 0.5 * age * p.ay)
			const vx = p.vx + age * p.ax
			const vy = p.vy + age * p.ay
			const speed = Math.sqrt(vx * vx + vy * vy) || 1
			dx = vx / speed
			dy = vy / speed
			// A quadratic Bezier reproduces this accelerating trajectory exactly.
			const trail = Math.min(age, p.trail)
			p.tailX = p.x - trail * (vx - 0.5 * trail * p.ax)
			p.tailY = p.y - trail * (vy - 0.5 * trail * p.ay)
			p.bendX = p.x - 0.5 * trail * vx
			p.bendY = p.y - 0.5 * trail * vy
			const edge = Math.max(Math.abs(p.x), p.y, -p.y + 7)
			light =
				Math.min(1, age * 11) *
				(1 - age ** 3) *
				Math.min(1, Math.max(0, (56 - edge) / 9))
		}
		// Subpixel narrowing makes births and cooling embers fade continuously.
		p.wingX = -dy * p.width * light * 0.5
		p.wingY = dx * p.width * light * 0.5
	}
}

function paintGrains(
	ctx: CanvasRenderingContext2D,
	grains: Spark[],
	thickness: number,
) {
	ctx.beginPath()
	for (const p of grains) {
		const x = p.wingX * thickness
		const y = p.wingY * thickness
		if (p.flake) {
			// Angular fragments have a glinting facet and a short trailing tip.
			ctx.moveTo(p.x + y, p.y - x)
			ctx.lineTo(p.x + x, p.y + y)
			ctx.lineTo(p.x - y * 1.8, p.y + x * 1.8)
			ctx.lineTo(p.x - x * 0.7, p.y - y * 0.7)
		} else {
			ctx.moveTo(p.tailX, p.tailY)
			ctx.quadraticCurveTo(
				p.bendX + x * 0.5,
				p.bendY + y * 0.5,
				p.x + x,
				p.y + y,
			)
			ctx.lineTo(p.x + y * 0.65, p.y - x * 0.65)
			ctx.lineTo(p.x - x, p.y - y)
			ctx.quadraticCurveTo(
				p.bendX - x * 0.5,
				p.bendY - y * 0.5,
				p.tailX,
				p.tailY,
			)
		}
		ctx.closePath()
	}
	ctx.fill()
}

function paintSparks(ctx: CanvasRenderingContext2D, groups: Spark[][]) {
	for (let i = 0; i < groups.length; i++) {
		if (i >= 3) {
			ctx.fillStyle = '#f08123'
			paintGrains(ctx, groups[i], 1.65)
		}
		ctx.fillStyle = EMBERS[i]
		paintGrains(ctx, groups[i], 1)
	}
}

const FILAMENTS = Array.from({ length: 12 }, (_, i) => ({
	start: i * 2.39996,
	length: 1.1 + (i % 5) * 0.38,
	radius: RADIUS + ((i % 4) - 1.5) * 0.81,
	speed: 0.48 + (i % 3) * 0.31,
	color: ['#ff821a', '#ffc242', '#fff1b0', '#ffac32'][i % 4],
	width: 0.48 + (i % 3) * 0.22,
}))

function paintFilaments(ctx: CanvasRenderingContext2D, time: number) {
	for (const strand of FILAMENTS) {
		const start = strand.start + time * strand.speed
		ctx.beginPath()
		for (let j = 0; j <= 20; j++) {
			const angle = start + strand.length * (j / 20)
			// Two moving transverse waves braid the strands across the seam.
			const radius =
				strand.radius +
				0.65 * Math.sin(angle * 4 - time * 3 + strand.start) +
				0.38 * Math.sin(angle * 9 + time * 2)
			const x = radius * Math.cos(angle)
			const y = radius * Math.sin(angle)
			if (j === 0) ctx.moveTo(x, y)
			else ctx.lineTo(x, y)
		}
		ctx.strokeStyle = strand.color
		ctx.lineWidth = strand.width
		ctx.stroke()
	}
}

export function createPortalPainter(canvas: HTMLCanvasElement) {
	let ctx: CanvasRenderingContext2D | null
	try {
		ctx = canvas.getContext('2d')
	} catch {
		return null
	}
	if (!ctx) return null
	const context = ctx
	const sparks = Array.from({ length: PARTICLE_COUNT }, (_, index) =>
		makeSpark(index),
	)
	// Each tint uses one filled path rather than a stroke/fill for every grain.
	const groups = EMBERS.map((_, color) =>
		sparks.filter((spark) => spark.color === color),
	)
	const corona = context.createRadialGradient(0, 0, 0, 0, 0, 35)
	corona.addColorStop(0, 'rgba(255,100,6,0)')
	corona.addColorStop(0.48, 'rgba(255,100,6,0)')
	corona.addColorStop(0.61, 'rgba(249,96,8,0.22)')
	corona.addColorStop(0.66, 'rgba(255,130,16,0.67)')
	corona.addColorStop(RADIUS / 35, '#ffba56')
	corona.addColorStop(0.71, 'rgba(218,78,6,0.86)')
	corona.addColorStop(0.77, 'rgba(245,92,7,0.31)')
	corona.addColorStop(0.87, 'rgba(245,92,7,0.08)')
	corona.addColorStop(1, 'rgba(251,96,7,0)')
	const bloom = context.createRadialGradient(0, 0, 0, 0, 0, 1)
	bloom.addColorStop(0, '#fff9d4')
	bloom.addColorStop(0.15, '#ffdf81')
	bloom.addColorStop(0.35, 'rgba(255,145,24,0.85)')
	bloom.addColorStop(0.7, 'rgba(247,98,8,0.23)')
	bloom.addColorStop(1, 'rgba(247,98,8,0)')
	let diameterPx = 0

	return {
		resize(surfaceSize: number, diameter: number, dpr: number) {
			if (surfaceSize <= 0 || diameter <= 0) return
			const pixels = Math.max(1, Math.round(surfaceSize * dpr))
			if (canvas.width !== pixels || canvas.height !== pixels) {
				canvas.width = pixels
				canvas.height = pixels
			}
			diameterPx = (diameter * pixels) / surfaceSize
		},
		draw(activeTimeMs: number) {
			const center = canvas.width / 2
			const time = activeTimeMs / 1000
			context.setTransform(1, 0, 0, 1, 0, 0)
			context.clearRect(0, 0, canvas.width, canvas.height)
			if (!diameterPx) return
			const scale = diameterPx / (2 * RADIUS)
			context.setTransform(scale, 0, 0, scale, center, center)
			context.fillStyle = corona
			context.fillRect(-35, -35, 70, 70)
			context.lineCap = 'round'
			paintFilaments(context, time)
			updateSparks(sparks, time)
			paintSparks(context, groups)
			context.globalCompositeOperation = 'lighter'
			context.fillStyle = bloom
			for (let i = 0; i < 4; i++) {
				const angle = fluxAngle(i, time)
				const x = center + Math.cos(angle) * RADIUS * scale
				const y = center + Math.sin(angle) * RADIUS * scale
				const size = scale * (3.7 + 1.1 * Math.sin(angle * 3 + i))
				context.setTransform(size, 0, 0, size, x, y)
				context.fillRect(-1, -1, 2, 2)
			}
			context.globalCompositeOperation = 'source-over'
		},
	}
}
