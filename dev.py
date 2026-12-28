"""Servidor local: serve a pasta public/ e a API em /api/gerar.
(Na Vercel este arquivo não é usado.)

  python dev.py             http://localhost:5000
  python dev.py --celular   https://<ip-do-computador>:5000, para testar no celular
                            na mesma rede Wi-Fi. A câmera e o GPS só funcionam em
                            HTTPS, então é criado um certificado temporário: o
                            navegador avisa, e é preciso aceitar para continuar.
                            Requer: pip install -r requirements-dev.txt
  python dev.py --app       http://<ip-do-computador>:5000, para o aplicativo gerar documentos
"""
import socket
import sys

from api.gerar import app


def _ip_local() -> str:
    with socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as s:
        s.connect(("192.0.2.1", 9))  # não envia nada; só descobre a interface de saída
        return s.getsockname()[0]


if __name__ == "__main__":
    if "--app" in sys.argv:
        # para o aplicativo Android em desenvolvimento: HTTP, visível na rede local, sem debug
        print(f"\nServidor do app: http://{_ip_local()}:5000\n")
        app.run(host="0.0.0.0", port=5000)
    elif "--celular" in sys.argv:
        print(f"\nAbra no celular: https://{_ip_local()}:5000\n")
        # sem debug: o depurador do Flask não pode ficar exposto na rede
        app.run(host="0.0.0.0", port=5000, ssl_context="adhoc")
    else:
        app.run(debug=True, port=5000)
