"""Cut a clay piece out of its photo and centre it on a see-through one.

Needs `pip install onnxruntime numpy scipy pillow` and the ISNet model:
https://github.com/danielgatis/rembg/releases/download/v0.0.0/isnet-general-use.onnx
"""
import numpy as np
from PIL import Image, ImageFilter, ImageOps
from scipy import ndimage

SIZE = 1024


def load_model(path):
    import onnxruntime
    options = onnxruntime.SessionOptions()
    options.intra_op_num_threads = 2
    return onnxruntime.InferenceSession(str(path), options, providers=["CPUExecutionProvider"])


def guess(session, photo):
    a = np.asarray(photo.resize((SIZE, SIZE), Image.LANCZOS), dtype="float32") / 255 - .5
    p = session.run(None, {session.get_inputs()[0].name: a.transpose(2, 0, 1)[None]})[0][0, 0]
    return (p - p.min()) / (p.max() - p.min())


def is_unsure(p):
    return ((p > .08) & (p < .92)).sum() > .25 * (p > .08).sum()


def darker(photo, power):
    return photo.point([int(255 * (v / 255) ** power) for v in range(256)] * 3)


def solid(guesses):
    """Pale clay on a white plate leaves the inside patchy while the outline still agrees,
    so join several tries and fill the shape in."""
    p = np.max(guesses, axis=0)
    shape = ndimage.binary_opening(ndimage.binary_fill_holes(p > .2), iterations=9)
    labels, n = ndimage.label(shape)
    if n > 1:
        shape = labels == 1 + int(np.argmax(ndimage.sum(shape, labels, range(1, n + 1))))
    return np.clip((ndimage.gaussian_filter(shape.astype("float32"), 2.5) - .3) / .5, 0, 1)


def find_piece(session, photo):
    p = guess(session, photo)
    if is_unsure(p):
        p = solid([p, guess(session, ImageOps.mirror(photo))[:, ::-1]]
                  + [guess(session, darker(photo, power)) for power in (2, 3)])
    return Image.fromarray((p * 255).astype("uint8")).resize(photo.size, Image.LANCZOS)


def open_hole(photo, mask):
    """Clear the wall seen through a hanging hole: a small, flat, round patch near the
    top centre of the piece in the same colour as the wall beside it."""
    w, h = 384, 512
    rgb = np.asarray(photo.resize((w, h), Image.LANCZOS)).astype("float32")
    m = np.asarray(mask.resize((w, h), Image.LANCZOS)).astype("float32") / 255
    ys, xs = np.where(m > .5)
    x0, x1, y0, y1 = xs.min(), xs.max(), ys.min(), ys.max()
    pw, ph = x1 - x0, y1 - y0
    zone = np.zeros_like(m, bool)
    zone[y0 + int(ph * .05):y0 + int(ph * .36), x0 + int(pw * .25):x0 + int(pw * .75)] = True
    outside = m < .02
    outside[y0 + int(ph * .4):] = False
    if outside.sum() < 200:
        return mask
    # The wall, or the white plate, whichever shows beside the hole.
    walls = [np.median(rgb[outside], axis=0)]
    light = rgb.sum(axis=2)
    lit = outside & (light > np.percentile(light[outside], 80))
    walls.append(np.median(rgb[lit], axis=0))
    best = None
    for wall in walls:
        # Compare colour more strictly than brightness, since the hole is often in shade.
        diff = rgb - wall
        lum = diff.mean(axis=2)
        near = (np.abs(diff - lum[..., None]).max(axis=2) < 13) & (np.abs(lum) < 42) & zone
        labels, n = ndimage.label(ndimage.binary_opening(near, iterations=1))
        for i in range(1, n + 1):
            blob = ndimage.binary_fill_holes(labels == i)
            area = blob.sum()
            by, bx = np.where(blob)
            bw, bh = np.ptp(bx) + 1, np.ptp(by) + 1
            round_ = area / (np.pi / 4 * bw * bh)
            if not (.05 * pw < bw < .24 * pw and .55 < bw / bh < 1.8 and round_ > .8):
                continue
            ring = ndimage.binary_dilation(blob, iterations=5) & ~ndimage.binary_dilation(blob, iterations=2)
            edge = np.abs(rgb[ring].mean(axis=0) - rgb[blob].mean(axis=0)).max()
            flat = rgb[blob].std(axis=0).max()
            if edge < 28 or flat > 20:
                continue
            if best is None or area > best.sum():
                best = blob
    if best is None:
        return mask
    hole = Image.fromarray((ndimage.binary_dilation(best) * 255).astype("uint8")).resize(photo.size, Image.BICUBIC)
    hole = hole.filter(ImageFilter.GaussianBlur(3))
    return Image.fromarray(np.minimum(np.asarray(mask), 255 - np.asarray(hole)))


def place(photo, mask):
    a = np.asarray(mask).astype("float32") / 255
    a = np.clip((a - .4) / .5, 0, 1)
    labels, n = ndimage.label(a > .3)
    if n > 1:
        sizes = ndimage.sum(np.ones_like(a), labels, range(1, n + 1))
        a[(labels != 1 + int(np.argmax(sizes))) & (labels > 0)] = 0
    mask = Image.fromarray((a * 255).astype("uint8"))
    x0, y0, x1, y1 = mask.point(lambda v: 255 if v > 60 else 0).getbbox()
    w, h = x1 - x0, y1 - y0
    height = int(max(h / .84, w / .80 * 1.25))
    width = int(height * .8)
    at = ((width - w) // 2 - x0, (height - h) // 2 - y0)
    # A soft shadow, see-through like the rest, so the piece sits on any colour.
    small = Image.new("L", (width // 8, height // 8))
    small.paste(mask.resize((mask.width // 8, mask.height // 8)), (at[0] // 8, (at[1] + int(height * .012)) // 8))
    shade = small.filter(ImageFilter.GaussianBlur(height / 8 * .012)).resize((width, height), Image.BICUBIC)
    out = Image.new("RGBA", (width, height), (20, 18, 16, 0))
    out.putalpha(shade.point(lambda v: int(v * .34)))
    piece = Image.new("RGBA", (width, height))
    piece.paste(photo, at)
    clear = Image.new("L", (width, height))
    clear.paste(mask, at)
    piece.putalpha(clear)
    return Image.alpha_composite(out, piece)


def cut_out(session, photo, outline=None):
    """`outline` is a mask drawn by hand for a photo the model cannot manage."""
    if outline and outline.exists():
        mask = Image.open(outline).convert("L").resize(photo.size, Image.BICUBIC)
    else:
        mask = open_hole(photo, find_piece(session, photo))
    return place(photo, mask)
