# NOTICE

media-editor 는 MIT 라이선스(LICENSE)입니다. 아래는 함께 배포되는 라이브러리와 모델의 라이선스입니다.
각 항목은 npm 패키지의 `package.json` / 모델 배포처(Hugging Face 모델 카드, MediaPipe 모델 카드) 를 직접 확인한 값입니다. AGPL·GPL·비상업 라이선스 구성요소는 없습니다.

## 라이브러리

| 구성요소 | 버전 | 용도 | 라이선스 |
|---|---|---|---|
| @jsquash/jpeg (mozjpeg) | 1.6.0 | JPEG 인코딩 | Apache-2.0 (코덱: mozjpeg, IJG/BSD 계열) |
| @jsquash/webp (libwebp) | 1.5.0 | WebP 인코딩 | Apache-2.0 (코덱: libwebp, BSD-3-Clause) |
| @jsquash/oxipng | 2.3.0 | PNG 최적화 | Apache-2.0 (코덱: oxipng, MIT) |
| @jsquash/resize | 2.1.1 | 크기 조절 | Apache-2.0 |
| @mediapipe/tasks-vision | 1.2.3 | 얼굴 감지 | Apache-2.0 |
| @paddleocr/paddleocr-js | 0.4.2 | 글자 인식 | Apache-2.0 |
| onnxruntime-web | 1.31.1 | OCR 추론(wasm), 배경 지우기 추론(WebGPU) | MIT |
| @techstark/opencv-js (OpenCV 4.10) | 4.10.0-release.1 | OCR 전처리, 문서 펴기 | Apache-2.0 |
| jscanify | 1.4.3 | 문서 펴기(원근 변환) | MIT |
| pdf-lib | 1.17.1 | PDF 만들기 | MIT |
| signature_pad | 5.1.8 | 사인 그리기 | MIT |
| mediabunny | 1.66.5 | 영상 변환(WebCodecs) | MPL-2.0 (파일 단위 copyleft. 수정 없이 사용) |
| clipper-lib (paddleocr-js 의존) | 6.4.2 | OCR 박스 계산 | BSL-1.0 (Boost) |
| js-yaml (paddleocr-js 의존) | 4.3.2 | OCR 설정 읽기 | MIT |
| @jsquash/avif | 2.1.1 | AVIF 저장(필요할 때만 불러옴, libavif 기반) | Apache-2.0 (libavif: BSD-2-Clause) |
| gifenc | 1.0.3 | GIF 저장(색 줄이기) | MIT |
| heic-to (libheif 포함) | 1.6.7 | HEIC/HEIF 열기(필요할 때만 불러옴, 수정 없이 사용) | LGPL-3.0 |
| utif2 | 4.1.0 | TIFF 열기(필요할 때만 불러옴) | MIT |
| @codemirror/{state,view,commands,search,language,lang-markdown}, @lezer/highlight | 6.44.5 외 | txt·md·csv 글 편집 | MIT |
| vite, vitest, typescript | - | 빌드·테스트 도구(배포물에 미포함) | MIT / MIT / Apache-2.0 |

## 모델 (이 사이트에 같이 호스팅, `public/models/`)

| 모델 | 파일 | 출처 | 라이선스 |
|---|---|---|---|
| MediaPipe BlazeFace short-range (face_detector, float16) | `models/face/blaze_face_short_range.tflite` | storage.googleapis.com/mediapipe-models (MediaPipe Model Card for BlazeFace Short Range) | Apache-2.0 |
| MediaPipe vision wasm | `models/mediapipe-wasm/vision_wasm_internal.{js,wasm}` | @mediapipe/tasks-vision 패키지 | Apache-2.0 |
| PP-OCRv5_mobile_det (ONNX) | `models/ocr/PP-OCRv5_mobile_det.tar` | PaddlePaddle/PP-OCRv5_mobile_det (Hugging Face), paddle-model-ecology | Apache-2.0 |
| korean_PP-OCRv5_mobile_rec (ONNX) | `models/ocr/korean_PP-OCRv5_mobile_rec.tar` | PaddlePaddle/korean_PP-OCRv5_mobile_rec (Hugging Face) | Apache-2.0 |
| en_PP-OCRv5_mobile_rec (ONNX) | `models/ocr/en_PP-OCRv5_mobile_rec.tar` | PaddlePaddle/en_PP-OCRv5_mobile_rec | Apache-2.0 |
| SAM 2.1 Hiera Tiny (ONNX q4f16) | `models/sam/*` | onnx-community/sam2.1-hiera-tiny-ONNX (원본 facebook/sam2.1-hiera-tiny) | Apache-2.0 |

OCR 모델 tar 는 원본 배포본에서 `inference.onnx`, `inference.yml` 두 파일만 남겨 다시 묶은 것입니다(내용 변경 없음).

OpenCV.js 는 별도 파일이 아니라 빌드 결과의 `assets/opencv-*.js` 청크로 호스팅됩니다. ONNX Runtime wasm 은 `assets/ort-wasm-simd-threaded-*.wasm` 으로 호스팅됩니다(스레드 1개, COOP/COEP 미사용).

SAM 인코더 가중치는 Cloudflare Pages 의 파일당 25MiB 제한 때문에 두 조각(`.0`, `.1`)으로 나눴습니다(이어 붙이면 원본과 같음). 배경 지우기용 ONNX Runtime wasm 은 빌드할 때 gzip 으로 줄여 `models/sam/ort-asyncify-*.bin` 으로 싣습니다.
