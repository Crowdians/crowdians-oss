<p align="center">
  <a href="../../README.md">English</a> ·
  <a href="ko.md">한국어</a> ·
  <a href="ja.md">日本語</a> ·
  <a href="zh-CN.md">简体中文</a> ·
  <a href="zh-TW.md">繁體中文</a> ·
  <strong>Español</strong> ·
  <a href="pt-BR.md">Português (Brasil)</a> ·
  <a href="fr.md">Français</a>
</p>

<h1 align="center">
  <a href="https://crowdians.com/landing/en"><img src="../../docs/images/crowdians.svg" alt="Crowdians" width="100%"></a>
</h1>

<p align="center">
  <strong>Varios asistentes de IA. Una sola memoria.</strong><br>
  Un diario privado para contar con tus palabras qué decidiste con la IA y por qué.
</p>

<p align="center">
  <strong><a href="#web">Empezar en la web</a></strong> ·
  <a href="https://crowdians.com/landing/en">Demo en inglés</a> ·
  <a href="#mcp">Conectar una app de IA</a> ·
  <a href="#local">Probar la CLI</a> ·
  <a href="https://crowdians.com/en/docs">Guías en inglés</a>
</p>

<p align="center">
  <picture>
    <source media="(prefers-reduced-motion: reduce)" srcset="../../docs/images/crowdians-demo-en.png">
    <img src="../../docs/images/crowdians-demo-en.gif" alt="Reviso y guardo en Crowdians el borrador de Claude Code, busco «envío» y le pregunto a Codex por qué elegimos el carrito." width="100%">
  </picture>
  <br><sub>Demostración de 20 segundos en inglés con datos de ejemplo · <a href="#example">Leer la nota en español</a></sub>
</p>

## ¿Qué es Crowdians?

Puedes debatir una idea con Claude y pedirle a Codex que la implemente. Crowdians reúne por proyecto las decisiones, los motivos y los cambios que hizo cada asistente.

Escribe tus notas o pídele un borrador a la IA. Tú decides qué guardar de la bandeja de entrada y qué repositorios puede consultar cada asistente.

- **Al planificar una función**, anota qué alternativas descartaste y por qué.
- **Al retomar una corrección**, comprueba qué cambió la IA, qué probó y qué queda por verificar.
- **Al revisar una decisión**, abre [la versión que consultaste](https://crowdians.com/en/docs/features/links) aunque el documento original haya cambiado.

<a name="example"></a>

### ¿Por qué decidimos mostrar el coste de envío en el carrito?

El código indica dónde aparece el importe estimado. La nota de la semana pasada explica por qué descartamos la página del producto.

> **Decidí mostrar el envío estimado junto al total del pedido**
>
> Cinco de las ocho personas que entrevistamos no vieron el coste de envío hasta el momento de pagar. Para calcularlo necesitamos el total del pedido y en la página del producto solo aparece el precio de un artículo.
>
> Claude propuso mostrar la estimación en el carrito. Elegí el espacio junto al total. Aún no hemos decidido qué dirección usar para calcularla.

Cuando añadas la nota a tu repositorio de Crowdians, podrás releerla o pedirle a Codex que busque el motivo antes de implementar el pago en la aplicación móvil.

<a name="web"></a>

## Prueba desde el navegador sin instalar nada

1. [Inicia sesión o crea una cuenta](https://crowdians.com/login) y [crea un repositorio privado](https://crowdians.com/repositories?create=repository) para tus notas. Puedes conectar la IA más tarde.
2. [Crea un documento](https://crowdians.com/repositories?create=document) titulado **Cuatro plazas en la primera clase de cerámica**. Escribe «Tenemos cuatro tornos. Con seis alumnos, dos tendrían que esperar». Guárdalo directamente, sin pasar por la bandeja de entrada.
3. [Busca «tornos»](https://crowdians.com/search?q=tornos). Aunque hayas olvidado el título, el motivo te permite encontrar la decisión.

<a name="mcp"></a>

## Usa tus notas en diferentes aplicaciones de IA

Sigue la [guía de conexión de tu aplicación](https://crowdians.com/en/docs/mcp). Si te pide la URL de un servidor MCP remoto, indica la siguiente.

```text
https://mcp.crowdians.com/mcp
```

1. Inicia sesión en Crowdians y crea un repositorio o elige uno existente. Concede **Submit drafts** para enviar borradores y **Read documents** para buscar.
2. Dile a tu asistente «Elegimos el carrito porque el envío depende del total del pedido. Guarda esta decisión en Crowdians».
3. [Revisa el borrador](https://crowdians.com/en/docs/review) en la bandeja de entrada, edítalo si lo necesitas y añádelo a tus documentos.
4. En otra conversación con acceso al mismo repositorio, pregunta «¿Por qué elegimos el carrito para mostrar el envío? Búscalo en Crowdians».

<details>
<summary>Instalar el complemento de Codex o Antigravity</summary>

**[Codex](../../plugins/crowdians/README.md)**

```sh
codex plugin marketplace add Crowdians/crowdians-oss
codex plugin add crowdians@crowdians
```

Reinicia Codex e inicia sesión en Crowdians cuando se te solicite.

**[Antigravity](../../antigravity/crowdians/README.md)**

Clona este repositorio y ejecuta los comandos desde su directorio raíz.

```sh
agy plugin validate ./antigravity/crowdians --strict
agy plugin install ./antigravity/crowdians
```

Ambos complementos usan el servicio alojado de Crowdians. Si ya añadiste el mismo servidor MCP manualmente, conserva una sola conexión.

</details>

<details>
<summary>Ver la bandeja de entrada, los resultados de búsqueda y la CLI local</summary>

Las capturas de la web muestran la interfaz en coreano. Los datos son de ejemplo.

<p align="center">
  <a href="../../docs/images/cr_review.jpg"><img src="../../docs/images/cr_review.jpg" width="48%" alt="Revisión de un borrador sobre métodos de pago"></a>
  <a href="../../docs/images/cr_search.jpg"><img src="../../docs/images/cr_search.jpg" width="48%" alt="Resultados de la búsqueda de gastos de envío"></a>
</p>
<p align="center">
  <a href="../../docs/images/crowdians-cli.png"><img src="../../docs/images/crowdians-cli.png" width="78%" alt="Búsqueda y lectura de borradores Markdown en la terminal"></a>
</p>

</details>

<a name="local"></a>

## Prueba local sin crear una cuenta

Con **Node.js 22.24.0 o posterior**, ejecuta estos comandos en una carpeta vacía. El ejemplo deja desactivado el registro automático.

```sh
npm install -g @crowdians/cli
crowdians init --no-agent
echo "El envío depende del total del pedido." | crowdians save "Mostrar el envío en el carrito"
crowdians find "envío"
```

En los resultados verás **Mostrar el envío en el carrito**. Sustituye `<ID>` por el identificador del resultado y ejecuta `crowdians show <ID>` para leer la nota.

¿Quieres que tu asistente escriba el siguiente borrador? [Activa los hooks del proyecto](https://crowdians.com/en/docs/cli) para Claude Code, Codex o Antigravity. También puedes [conectar un cliente MCP local](../../apps/mcp/LOCAL.md).

## ¿Dónde se guardan los datos?

Crowdians no sube automáticamente la conversación entera. Cuando envías un borrador, su título y su contenido pueden pasar por OpenRouter para que un modelo externo sugiera un tipo de documento. [Consulta qué datos se transmiten](https://crowdians.com/en/docs/privacy).

- **Borradores locales.** La CLI guarda el texto en Markdown en `.crowdians/drafts/` y los títulos, el historial de cambios y el estado de envío en `.crowdians/state.json`.
- **Envío desde la CLI.** Después de [iniciar sesión y vincular un repositorio](../../apps/cli/README.md#accounts-and-repositories), `crowdians submit <ID>` envía a tu bandeja los borradores seleccionados, las revisiones pendientes, los enlaces y las referencias a commits asociados.
- **MCP remoto.** La aplicación envía a Crowdians los datos que reciben las herramientas, como el texto del borrador y las consultas. Los borradores llegan directamente a la bandeja. Tú eliges cuáles se convierten en documentos que puedes buscar.

## Cómo colaborar

¿Te atascaste en algún paso? [Abre una incidencia](https://github.com/Crowdians/crowdians-oss/issues) e indica qué aplicación usaste, qué esperabas y qué ocurrió. Omite las conversaciones y las credenciales. [Comunica los problemas de seguridad en privado](../../SECURITY.md).

Si mejoras el código o una traducción, abre una solicitud de cambios e indica cómo comprobaste el resultado.

Para explorar el código, ejecuta `node apps/cli/cli.mjs --help` desde la raíz del repositorio o consulta la [guía de desarrollo](../../DEVELOPMENT.md).

| Componente | Por dónde empezar |
| --- | --- |
| [CLI](../../apps/cli/README.md) | [Hooks de agentes](../../apps/cli/agents.mjs) · [Archivos Markdown](../../apps/cli/draft-files.mjs) · [Pruebas de registro](../../apps/cli/test/recording.test.mjs) |
| [MCP](../../apps/mcp/README.md) | [Límites del proyecto](../../apps/mcp/local.mjs) · [Herramientas remotas](../../apps/mcp/server.mjs) |
| Web · Next.js | [Funcionamiento de la bandeja de entrada](../../apps/web/src/features/review) |
| [API](../../apps/api/README.md) · FastAPI | [Cambios simultáneos de consentimiento](../../apps/api/src/crowdians_api/presentation/analytics.py) · [Métricas de uso](../../apps/api/src/crowdians_api/infrastructure/analytics.py) · [Pruebas de límites](../../apps/api/tests/test_plan_trial.py) |

<details>
<summary>¿Qué incluye el código público?</summary>

Se excluyen la configuración de producción, las cuentas, las credenciales y los datos de usuarios. La versión pública usa gráficos alternativos, fuentes del sistema y textos legales de ejemplo.

La CLI y los ejemplos de conexión usan por defecto el servicio alojado de Crowdians. Si usas tu propio servidor, revisa las direcciones y los permisos y sustituye las condiciones de uso, el aviso de privacidad y los datos del operador.

</details>

## Licencias

- [AGPL-3.0-only](../../LICENSES/AGPL-3.0-only.txt) · Web, API, documentación y demás archivos propios salvo las excepciones siguientes.
- [Apache-2.0](../../LICENSES/Apache-2.0.txt) · CLI, MCP, complementos, Antigravity y configuración del catálogo de complementos.

Consulta las [licencias por ruta](../../LICENSE) y los [avisos de terceros](../../THIRD_PARTY.md). Crowdians se reserva los derechos sobre su nombre y sus logotipos.
