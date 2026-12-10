const size = 192;
const motionPreference = matchMedia('(prefers-reduced-motion: reduce)');
const interpolate = (from, to, progress) => from + (to - from) * progress;

function makeFaceBase(image) {
    const base = document.createElement('canvas');
    base.width = base.height = size;
    const context = base.getContext('2d');
    context.drawImage(image, 0, 0, size, size);
    const pixels = context.getImageData(0, 0, size, size);
    const { data } = pixels;

    // Restore the skin underneath the printed expression from the surrounding pixels.
    function fillColumn(x, top, bottom) {
        const start = (top * size + x) * 4;
        const end = (bottom * size + x) * 4;
        for (let y = top + 1; y < bottom; y++) {
            const pixel = (y * size + x) * 4;
            const fraction = (y - top) / (bottom - top);
            for (let channel = 0; channel < 3; channel++) {
                data[pixel + channel] = interpolate(data[start + channel], data[end + channel], fraction);
            }
        }
    }

    for (let x = 69; x <= 92; x++) fillColumn(x, 61, 78);
    for (let x = 103; x <= 124; x++) fillColumn(x, 60, 77);
    for (let x = 39; x <= 151; x++) {
        const t = (x - 39) / 112;
        const middle = Math.round(88 * (1 - t) ** 2 + 216 * t * (1 - t) + 85 * t ** 2);
        fillColumn(x, middle - 7, middle + 7);
    }
    context.putImageData(pixels, 0, 0);
    return base;
}

class ProgressPill extends HTMLElement {
    static observedAttributes = ['data-happiness'];
    #base;
    #context;
    #expression = 0;
    #frame = 0;

    get #target() { return Number(this.dataset.happiness) / 10; }

    async connectedCallback() {
        if (this.#context) {
            this.#expression = this.#target;
            this.#paint();
            return;
        }
        const image = this.querySelector('img');
        try {
            await image.decode();
            if (!this.isConnected || this.#context) return;
            const canvas = document.createElement('canvas');
            canvas.width = canvas.height = size * 2;
            this.#base = makeFaceBase(image);
            this.#context = canvas.getContext('2d');
            this.#context.scale(2, 2);
            this.#expression = this.#target;
            this.#paint();
            this.append(canvas);
            image.hidden = true;
        } catch {
            // Keep the original pill visible if the bitmap or canvas is unavailable.
        }
    }

    disconnectedCallback() { cancelAnimationFrame(this.#frame); }

    attributeChangedCallback(_, previous, next) {
        if (!this.#context || previous === next) return;
        cancelAnimationFrame(this.#frame);
        const to = this.#target;
        if (motionPreference.matches) {
            this.#expression = to;
            this.#paint();
            return;
        }
        const from = this.#expression;
        const start = performance.now();
        const animate = now => {
            const t = Math.max(0, Math.min(1, (now - start) / 460));
            this.#expression = interpolate(from, to, t * t * (3 - 2 * t));
            this.#paint();
            if (t < 1) this.#frame = requestAnimationFrame(animate);
        };
        this.#frame = requestAnimationFrame(animate);
    }

    #paint() {
        const ctx = this.#context;
        const joy = this.#expression;
        ctx.clearRect(0, 0, size, size);
        ctx.drawImage(this.#base, 0, 0);
        ctx.lineCap = 'round';

        const eyeWidth = interpolate(0.5, 7.5, joy);
        const brow = interpolate(0, 13, joy);
        ctx.strokeStyle = '#651728';
        ctx.lineWidth = 4.8;
        for (const [x, y] of [[80, 73], [113, 71]]) {
            ctx.beginPath();
            ctx.moveTo(x - eyeWidth, y);
            ctx.quadraticCurveTo(x, y - brow, x + eyeWidth, y);
            ctx.stroke();
        }

        const width = interpolate(42, 53, joy);
        const ends = interpolate(90, 83, joy);
        const curve = interpolate(91, 122, joy);
        for (const [offset, color, weight] of [[2, '#ffaaa0', 5.4], [0, '#a74b52', 4.4]]) {
            ctx.strokeStyle = color;
            ctx.lineWidth = weight;
            ctx.beginPath();
            ctx.moveTo(95 - width, ends + offset + 1);
            ctx.quadraticCurveTo(95, curve + offset, 95 + width, ends + offset - 1);
            ctx.stroke();
        }
    }
}

customElements.define('pillon-progress-pill', ProgressPill);
