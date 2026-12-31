# Modelos de IA

| Arquivo | O que faz | Origem | Licença |
|---|---|---|---|
| `vias.onnx` | localiza buracos e, em caráter **experimental**, rachaduras | D-FINE nano treinado neste projeto com o RDD2022 Japão (D00, D10, D20, D40) e o [Urban-Anomaly](https://zenodo.org/records/21724346), com ajustes usando fotos do teste de rua e três bases brasileiras: [BR-AsPavDam](https://zenodo.org/records/16291115), [BR-RoadDefects-GoPro](https://zenodo.org/records/24990106) e [UNIVALI/DNIT](https://data.mendeley.com/datasets/t576ydh9v8) | modelo base Apache 2.0; fotos com licença a confirmar (ver abaixo) |
| `cidade.onnx` | **experimental**: pichação (a classe de placa que ele também traz não é mais usada) | D-FINE nano treinado neste projeto com o Urban-Anomaly | modelo base Apache 2.0; fotos com licença a confirmar (ver abaixo) |
| `placa.onnx` | **experimental**: localiza placas de trânsito na foto | D-FINE nano treinado neste projeto com [BTSW](https://github.com/jean2612/Dataset-Placas-Transito), [Brazilian Traffic Signs](https://universe.roboflow.com/projetos-abip9/brazilian-traffic-signs-hnifq), [merged damaged signs](https://universe.roboflow.com/sign-detection-x0fra/merged-damaged-signs), uma base do Zenodo e fotos sem placa do RDD2022 Japão e do Urban-Anomaly | modelo base Apache 2.0; fotos: ver abaixo |
| `placa-estado.onnx` | **experimental**: diz se a placa recortada está danificada | MobileNetV3 pequena treinada neste projeto com merged damaged signs, [Damaged Traffic Signs](https://universe.roboflow.com/matyworkspace/damaged-traffic-signs), [Multi-label Damaged Signs](https://universe.roboflow.com/graff/multi-label-damaged-signs), Urban-Anomaly, BTSW, Zenodo e Brazilian Traffic Signs | modelo base BSD 3 (torchvision); fotos: ver abaixo |
| `entulho.onnx` | **experimental**: localiza entulho pequeno e distante, visto de carro ou moto (as classes de lixo e poda que ele traz não são usadas) | D-FINE nano treinado neste projeto com o [SmartDetector](https://universe.roboflow.com/detecta-u6tcv/smartdetector) | modelo base Apache 2.0; fotos CC BY 4.0 (exige citar o autor) |
| `cena.onnx` | parte visual do TinyCLIP-ViT-8M, reconhece lixo, entulho e mato alto | [wkcn/TinyCLIP](https://huggingface.co/wkcn/TinyCLIP-ViT-8M-16-Text-3M-YFCC15M), convertido por [BitesBytesLab](https://huggingface.co/BitesBytesLab/TinyCLIP-ViT-8M-16-Text-3M-YFCC15M-ONNX) | MIT no modelo original |
| `cena-novos.json` | **experimental**: frases de rua sem calçamento, árvore caída/galhos e alagamento, e de piso de paralelepípedo (onde a rachadura é ignorada), comparadas pelo `cena.onnx` | gerado neste projeto | – |
| `cena-entulho.json` | **experimental**: corrige para entulho o que as frases chamaram de lixo | camada linear treinada neste projeto sobre o `cena.onnx`, com o SmartDetector, ruas do RDD2022 Japão e fotos do teste real | SmartDetector: CC BY 4.0 |
| `faixa.onnx` | **experimental**: localiza faixa de pedestre apagada | D-FINE nano treinado neste projeto (pasta `treino-rua-em-dia`, fora do repositório) com a classe D43 do [RDD2022 Japão](https://figshare.com/articles/dataset/RDD2022_-_The_multi-national_Road_Damage_Dataset_released_through_CRDDC_2022/21431547) | modelo base Apache 2.0; fotos: os autores informam CC BY-SA 4.0 para a versão de 2018, o FigShare não informa a de 2022 (confirmar antes de publicar) |
| `rosto.onnx` | YuNet: acha rostos para borrar antes de a foto ser salva | [OpenCV Zoo](https://github.com/opencv/opencv_zoo/tree/main/models/face_detection_yunet) (`face_detection_yunet_2023mar.onnx`) | MIT |
| `placa-carro.onnx` | acha placas de veículos para borrar antes de a foto ser salva | YOLOv9-t 384 do [open-image-models](https://github.com/ankandrew/open-image-models) (`yolo-v9-t-384-license-plates-end2end.onnx`) | MIT no repositório; o YOLOv9 original é GPL-3.0, confirmar antes de publicar |
| `veiculo.onnx` | acha carros, motos, ônibus e caminhões: uma placa de veículo só é borrada se estiver dentro de um | D-FINE nano treinado no COCO ([ustc-community/dfine-nano-coco](https://huggingface.co/ustc-community/dfine-nano-coco)), sem treino extra | Apache 2.0 |
| `cena.json` | frases que definem cada categoria, já convertidas em vetores | gerado neste projeto | – |

**Antes de publicar**, confirme as licenças das fotos de treino:
- o Urban-Anomaly declara CC BY 4.0, mas há fotos com marca do Google Street View e de bancos de
  imagem, que o autor do conjunto talvez não pudesse redistribuir;
- o FigShare não informa a licença da versão 2022 do RDD;
- os conjuntos do Roboflow informam CC BY 4.0 (exigem citar os autores);
- as três bases brasileiras do `vias.onnx` informam CC BY 4.0 (exigem citar os autores): a
  BR-RoadDefects-GoPro pede a citação do arXiv:2612.18544, e a BR-AsPavDam também diz que foi
  liberada para uso acadêmico (confirmar com os autores);
- a licença do BTSW e a da base do Zenodo não foram conferidas.
