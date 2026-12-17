import os
import io
import base64
import numpy as np
from PIL import Image
from blind_watermark import WaterMark, bw_notes

bw_notes.close()

WM_BITS = 64
WM_PASSWORD_IMG = 1
WM_PASSWORD_WM = 1


def text_to_bits(message):
    """Convert UTF-8 text into a sequence of bits."""
    data = message.encode("utf-8")
    return np.unpackbits(np.frombuffer(data, dtype=np.uint8))


def bits_to_text(bits):
    """Convert a sequence of bits back into UTF-8 text."""
    data = np.packbits(bits).tobytes()
    return data.decode("utf-8")


def _load_image(image_input):
    """Load an image from filepath, raw bytes, file-like stream, or numpy array."""
    if isinstance(image_input, np.ndarray):
        return image_input
 
    with Image.open(image_input) as img:
        img.thumbnail((1280, 1280), Image.Resampling.LANCZOS)
        return np.array(img.convert("RGB"))
    try:
        if isinstance(image_input, (bytes, bytearray)):
            with Image.open(io.BytesIO(image_input)) as img:
                return np.array(img.convert("RGB"))

        if hasattr(image_input, "read"):
            content = image_input.read()
            if hasattr(image_input, "seek"):
                image_input.seek(0)
            with Image.open(io.BytesIO(content)) as img:
                return np.array(img.convert("RGB"))

        if hasattr(image_input, "stream") and hasattr(image_input.stream, "read"):
            content = image_input.stream.read()
            if hasattr(image_input.stream, "seek"):
                image_input.stream.seek(0)
            with Image.open(io.BytesIO(content)) as img:
                return np.array(img.convert("RGB"))

        if isinstance(image_input, (str, os.PathLike)):
            with Image.open(str(image_input)) as img:
                return np.array(img.convert("RGB"))
    except Exception as e:
        raise ValueError(f"Could not load image: {e}") from e

    raise TypeError(f"Unsupported image input type: {type(image_input)}")


def encode_message(image_input, message, output_path="encoded.png"):
    """
    Embeds a numeric secret ID into an image using DWT-DCT-SVD watermarking
    (blind-watermark) so it survives lossy compression.
    """
    image = _load_image(image_input).copy()

    msg = str(message).strip()
    try:
        uid = int(msg)
        if uid < 0 or uid >= (1 << WM_BITS):
            raise ValueError(f"ID {uid} out of 64-bit range.")
        payload_bytes = uid.to_bytes(WM_BITS // 8, "big")
    except ValueError:
        try:
            padded = msg + "=" * (-len(msg) % 4)
            payload_bytes = base64.urlsafe_b64decode(padded.encode("ascii"))
        except Exception as exc:
            raise ValueError("Watermark payload must be an integer ID or 8-byte URL-safe token.") from exc
        if len(payload_bytes) != WM_BITS // 8:
            raise ValueError("Watermark payload must be an integer ID or 8-byte URL-safe token.")

    wm_bits = np.unpackbits(np.frombuffer(payload_bytes, dtype=np.uint8))

    bwm = WaterMark(password_img=WM_PASSWORD_IMG, password_wm=WM_PASSWORD_WM)
    bwm.read_img(img=image)
    bwm.read_wm(wm_bits, mode="bit")
    embed_img = bwm.embed()

    if output_path:
        out_dir = os.path.dirname(output_path)
        if out_dir:
            os.makedirs(out_dir, exist_ok=True)
        Image.fromarray(np.clip(embed_img, 0, 255).astype(np.uint8)).save(output_path)

    return embed_img


def encode_message_to_bytes(image_input, message):
    """Encodes a message into the image and returns PNG formatted bytes."""
    encoded_img = encode_message(image_input, message, output_path=None)
    buffer = io.BytesIO()
    img_out = Image.fromarray(encoded_img)
    img_out.save(buffer, format="PNG")
    return buffer.getvalue()


def decode_message(image_input):
    """
    Extracts the 64-bit integer ID from a watermarked image using blind-watermark.
    """
    image = _load_image(image_input)

    bwm = WaterMark(password_img=WM_PASSWORD_IMG, password_wm=WM_PASSWORD_WM)
    raw_bits = bwm.extract(embed_img=image, wm_shape=WM_BITS, mode="bit")
    bits = (np.asarray(raw_bits) >= 0.5).astype(np.uint8)
    payload_bytes = np.packbits(bits).tobytes()

    if int.from_bytes(payload_bytes, "big") <= 0:
        raise ValueError("No valid secret ID found in this image.")

    return base64.urlsafe_b64encode(payload_bytes).rstrip(b"=").decode("ascii")

    return str(uid)
