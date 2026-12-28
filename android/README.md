# Rua em Dia para Android (protótipo)

Valida uma coisa só: mapear a rua **com outro app na frente**, por um botão flutuante.
Ainda não gera o documento; isso continua no PWA.

## O que faz

- Serviço em primeiro plano com câmera, GPS e a mesma IA do PWA (`public/modelos`).
- Botão flutuante sobre outros apps: Marcar, Pausar e Encerrar.
- Endereços de João Pessoa offline (`public/dados`). Os nomes saem sem acento, como no IBGE.
- Registros e fotos ficam só no aparelho. O app não pede permissão de internet.

## Compilar

Precisa do SDK do Android (plataforma 35) e do JDK 17 ou mais novo.

```bash
cd android
./gradlew :app:assembleDebug              # celular (arm64)
./gradlew :app:assembleDebug -Pabi=x86_64 # emulador
```

O APK sai em `app/build/outputs/apk/debug/app-debug.apk`.

## Instalar no celular

Com a depuração USB ligada: `adb install -r app/build/outputs/apk/debug/app-debug.apk`.
Sem cabo: copie o APK para o celular, abra-o e permita a instalação.

## Roteiro de teste

1. Libere câmera, localização precisa, "aparecer sobre outros apps" e notificações.
2. Toque em **Começar a mapear** e abra o Google Maps ou o app de motorista.
3. Depois de 20 a 30 minutos, volte ao Rua em Dia e anote: análises com o app fora da tela,
   tempo por análise, temperatura da bateria e quanto a bateria caiu.

## Limites conhecidos

- O Android esconde o botão em telas sensíveis (Ajustes, pedidos de permissão).
- Alguns fabricantes encerram apps em segundo plano para poupar bateria.
- Se outro app abrir a câmera, o mapeamento fica sem imagem até ela ser liberada.
- O APK é de depuração, para teste. A publicação na Play Store é outra etapa.
