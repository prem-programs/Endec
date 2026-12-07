import os
import cv2
import numpy as np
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

    if isinstance(image_input, (bytes, bytearray)):
        arr = np.frombuffer(image_input, dtype=np.uint8)
        img = cv2.imdecode(arr, cv2.IMREAD_COLOR)
        if img is None:
            raise ValueError("Could not decode image from provided bytes.")
        return img

    if hasattr(image_input, "read"):
        content = image_input.read()
        if hasattr(image_input, "seek"):
            image_input.seek(0)
        arr = np.frombuffer(content, dtype=np.uint8)
        img = cv2.imdecode(arr, cv2.IMREAD_COLOR)
        if img is None:
            raise ValueError("Could not decode image from stream.")
        return img

    if hasattr(image_input, "stream") and hasattr(image_input.stream, "read"):
        content = image_input.stream.read()
        if hasattr(image_input.stream, "seek"):
            image_input.stream.seek(0)
        arr = np.frombuffer(content, dtype=np.uint8)
        img = cv2.imdecode(arr, cv2.IMREAD_COLOR)
        if img is None:
            raise ValueError("Could not decode image from FileStorage stream.")
        return img

    if isinstance(image_input, (str, os.PathLike)):
        img = cv2.imread(str(image_input), cv2.IMREAD_COLOR)
        if img is None:
            raise ValueError(f"Could not load image from path: {image_input}")
        return img

    raise TypeError(f"Unsupported image input type: {type(image_input)}")


def encode_message(image_input, message, output_path="encoded.png"):
    """
    Embeds a numeric secret ID into an image using DWT-DCT-SVD watermarking
    (blind-watermark) so it survives lossy compression.
    """
    image = _load_image(image_input).copy()

    try:
        uid = int(str(message).strip())
    except (ValueError, TypeError) as exc:
        raise ValueError("Watermark payload must be an integer ID.") from exc

    if uid < 0 or uid >= (1 << WM_BITS):
        raise ValueError(f"ID {uid} out of 64-bit range.")

    payload_bytes = uid.to_bytes(WM_BITS // 8, "big")
    wm_bits = np.unpackbits(np.frombuffer(payload_bytes, dtype=np.uint8))

    bwm = WaterMark(password_img=WM_PASSWORD_IMG, password_wm=WM_PASSWORD_WM)
    bwm.read_img(img=image)
    bwm.read_wm(wm_bits, mode="bit")
    embed_img = bwm.embed()

    if output_path:
        out_dir = os.path.dirname(output_path)
        if out_dir:
            os.makedirs(out_dir, exist_ok=True)
        success = cv2.imwrite(output_path, embed_img)
        if not success:
            raise IOError(f"Could not save output image to {output_path}")

    return embed_img


def encode_message_to_bytes(image_input, message):
    """Encodes a message into the image and returns PNG formatted bytes."""
    encoded_img = encode_message(image_input, message, output_path=None)
    success, buffer = cv2.imencode('.png', encoded_img)
    if not success:
        raise IOError("Could not encode image into PNG buffer.")
    return buffer.tobytes()


def decode_message(image_input):
    """
    Extracts the 64-bit integer ID from a watermarked image using blind-watermark.
    """
    image = _load_image(image_input)

    bwm = WaterMark(password_img=WM_PASSWORD_IMG, password_wm=WM_PASSWORD_WM)
    raw_bits = bwm.extract(embed_img=image, wm_shape=WM_BITS, mode="bit")
    bits = (np.asarray(raw_bits) >= 0.5).astype(np.uint8)
    uid = int.from_bytes(np.packbits(bits).tobytes(), "big")

    if uid <= 0:
        raise ValueError("No valid secret ID found in this image.")

    return str(uid)
