import io
import numpy as np
import pytest
from PIL import Image
from backend.app import app
from backend.db import db


@pytest.fixture
def client():
    app.config['TESTING'] = True
    with app.test_client() as client:
        with app.app_context():
            db.create_all()
        yield client


def create_dummy_image_bytes():
    img = Image.new("RGB", (256, 256), color=(128, 128, 128))
    buf = io.BytesIO()
    img.save(buf, format="PNG")
    buf.seek(0)
    return buf


def test_secret_flow(client):
    res = client.post('/secret', json={
        'message': 'test cipher',
        'expiry': 1,
        'burn': True,
        'has_password': False
    })
    assert res.status_code == 201
    data = res.get_json()
    uid = data['id']

    # Metadata endpoint must NOT expose ciphertext
    res_meta = client.get(f'/api/secret/{uid}')
    assert res_meta.status_code == 200
    meta = res_meta.get_json()
    assert 'emessage' not in meta
    assert meta['burn_after_reading'] is True

    # First reveal returns ciphertext and burns atomically (no /burn call needed)
    res_reveal = client.post(f'/api/secret/{uid}/reveal')
    assert res_reveal.status_code == 200
    assert res_reveal.get_json()['emessage'] == 'test cipher'

    # Second reveal and metadata lookup must return 404
    assert client.post(f'/api/secret/{uid}/reveal').status_code == 404
    assert client.get(f'/api/secret/{uid}').status_code == 404


def test_secret_keep_until_expiry_and_manual_burn(client):
    res = client.post('/secret', json={
        'message': 'keep-cipher',
        'expiry': 1,
        'burn': False,
        'has_password': True
    })
    assert res.status_code == 201
    uid = res.get_json()['id']

    assert client.post(f'/api/secret/{uid}/reveal').status_code == 200
    assert client.post(f'/api/secret/{uid}/reveal').status_code == 200

    res_burn = client.post(f'/api/secret/{uid}/burn')
    assert res_burn.status_code == 200
    assert client.get(f'/api/secret/{uid}').status_code == 404


def test_stegano_end_to_end(client):
    import base64
    import secrets

    img_io = create_dummy_image_bytes()
    wm_key = base64.b64encode(secrets.token_bytes(16)).decode('ascii')
    cipher = 'c2FsdDEyMzQ1Njc4OTA=:aXYxMjM0NTY3ODkwMTI=:Y2lwaGVydGV4dA=='

    # Raw plaintext must be rejected
    bad_res = client.post('/api/steg/enc', data={
        'message': 'super-secret-text',
        'image': (create_dummy_image_bytes(), 'carrier.png'),
        'expiry': 1,
        'burn': True,
        'has_password': False
    }, content_type='multipart/form-data')
    assert bad_res.status_code == 400

    # 1. Encode encrypted secret into carrier image
    res = client.post('/api/steg/enc', data={
        'message': cipher,
        'wm_key': wm_key,
        'image': (img_io, 'carrier.png'),
        'expiry': 1,
        'burn': True,
        'has_password': False
    }, content_type='multipart/form-data')

    assert res.status_code == 201
    data = res.get_json()
    assert data['success'] is True
    uid = data['id']
    download_url = data['download_url']

    # 2. Download encoded image
    res_download = client.get(download_url)
    assert res_download.status_code == 200
    assert res_download.content_type == 'image/png'
    encoded_png_bytes = res_download.data

    # 3. Decode secret from the encoded image (atomically burns because burn=True)
    encoded_io = io.BytesIO(encoded_png_bytes)
    res_dec = client.post('/api/steg/dec', data={
        'image': (encoded_io, 'encoded.png')
    }, content_type='multipart/form-data')

    assert res_dec.status_code == 200
    dec_data = res_dec.get_json()
    assert dec_data['success'] is True
    assert dec_data['uid'] == uid
    assert dec_data['wm_key'] == wm_key
    assert dec_data['secret']['emessage'] == cipher
    assert dec_data['secret']['burn_after_reading'] is True

    # 4. Already burned server-side without calling /burn
    res_download_after_burn = client.get(download_url)
    assert res_download_after_burn.status_code == 404
    res_dec_again = client.post('/api/steg/dec', data={
        'image': (io.BytesIO(encoded_png_bytes), 'encoded.png')
    }, content_type='multipart/form-data')
    assert res_dec_again.status_code == 404


def test_500_handler_hides_traceback():
    from backend.app import handle_500

    with app.test_request_context('/api/test-error'):
        resp, status = handle_500(RuntimeError("sensitive-db-secret"))
        assert status == 500
        body = resp.get_data(as_text=True)
        assert 'Traceback' not in body
        assert 'sensitive-db-secret' not in body

    with app.test_request_context('/some-page'):
        body, status = handle_500(RuntimeError("sensitive-db-secret"))
        assert status == 500
        assert 'Traceback' not in body
        assert 'sensitive-db-secret' not in body
    
def test_index_page_structure_and_no_cache(client):
    res = client.get('/')
    assert res.status_code == 200
    html = res.data.decode('utf-8')
    # Verify no file tab in tabs
    assert 'data-tab="file"' not in html
    # Verify contenteditable div instead of textarea for standard message
    assert '<textarea id="message"' not in html
    assert 'id="message"' in html
    assert 'id="attachBtn"' in html
    assert 'id="optionsContainer"' in html
    # Verify steganography cover card and message card exist
    assert 'id="stegCoverCard"' in html
    assert 'id="stegMessage"' in html
    assert 'id="loadSampleCoverBtn"' in html
    # Verify no-cache header
    assert 'no-store' in res.headers.get('Cache-Control', '')


def test_decoder_page_tabs_and_image_section(client):
    res = client.get('/decrypter')
    assert res.status_code == 200
    html = res.data.decode('utf-8')
    # Verify raw message textarea and message tabs are removed
    assert 'id="emessage"' not in html
    assert 'id="decTabCipher"' not in html
    # Verify image dropzone exists
    assert 'id="stegDecDropzone"' in html
    assert 'id="steg-decode-select"' in html



def test_stegano_validation_errors(client):
    # Missing message
    img_io = create_dummy_image_bytes()
    res = client.post('/api/steg/enc', data={
        'image': (img_io, 'carrier.png')
    }, content_type='multipart/form-data')
    assert res.status_code == 400

    # Missing image
    res = client.post('/api/steg/enc', data={
        'message': 'hello'
    }, content_type='multipart/form-data')
    assert res.status_code == 400

    # Decode without image
    res = client.post('/api/steg/dec', data={}, content_type='multipart/form-data')
    assert res.status_code == 400

    # Decode invalid image with no secret
    img_clean = create_dummy_image_bytes()
    res = client.post('/api/steg/dec', data={
        'image': (img_clean, 'clean.png')
    }, content_type='multipart/form-data')
    assert res.status_code == 400
