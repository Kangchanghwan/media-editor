// OpenCV 모듈 객체는 then 이 붙어 있어 dynamic import 결과로 곧바로 await 하면 멈춘다.
// 정적으로 가져와 객체에 감싸서 내보내고, 이 파일을 dynamic import 한다.
import cvModule from '@techstark/opencv-js'
export const holder: { mod: any } = { mod: cvModule }
