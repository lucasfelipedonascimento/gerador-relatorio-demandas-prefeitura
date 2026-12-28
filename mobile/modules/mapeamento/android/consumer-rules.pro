# o código nativo do ONNX Runtime procura estas classes pelo nome: o R8 não pode renomeá-las
-keep class ai.onnxruntime.** { *; }
