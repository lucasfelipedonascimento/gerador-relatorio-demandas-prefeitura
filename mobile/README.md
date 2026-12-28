# Rua em Dia: app Android (Expo)

Protótipo do mapeamento com outro app na frente, por um botão flutuante.
A tela é React Native (`App.tsx`); câmera, IA, GPS e botão flutuante são código Kotlin em
`modules/mapeamento`. Os modelos e endereços vêm de `../public`.

**Não funciona no Expo Go**, que não traz esse código nativo. Use o build próprio, abaixo.

## Desenvolver (celular no cabo, com depuração USB)

```bash
cd mobile
npm install
npx expo run:android --device
```

Compila, instala e inicia o servidor. Depois, para mudanças só na tela, basta `npx expo start`.
Mudou Kotlin ou `app.json`: rode `npx expo run:android` de novo.

## APK que funciona sem o computador (para testar na rua)

```bash
npx expo prebuild -p android
cd android && ./gradlew :app:assembleRelease -PreactNativeArchitectures=arm64-v8a
```

Sai em `android/app/build/outputs/apk/release/app-release.apk`. É assinado com a chave de
depuração: serve para teste, não para a Play Store.
