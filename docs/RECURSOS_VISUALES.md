# Recursos visuales de Terra & Brasa

## Fotografía editorial

- Archivo integrado: `frontend/public/images/brasa-editorial.png`.
- Método: herramienta integrada `image_gen`, sin API ni servicios de imágenes externos en la aplicación.
- Uso: portada y fondo de ingreso. Es una imagen generada para ambientar el restaurante; los indicadores del panel provienen de la API y PostgreSQL.

Prompt utilizado:

```text
Use case: photorealistic-natural. Create a premium editorial food photograph for the local Lima restaurant website Terra & Brasa. Landscape 1536x1024 composition. A beautifully seared thick sliced beef steak with realistic juices, grilled potatoes and charred vegetables on a matte dark ceramic plate on rustic walnut tabletop. Warm firelit restaurant ambience with soft distant ember bokeh, understated linen napkin and cutlery, wisps of steam, natural imperfect appetizing textures. Three quarter close-up camera, plate placed center-right, darker quiet negative space at left for HTML title overlay. Authentic high end restaurant photography, deep olive shadows and amber highlights, restrained saturation. No text, no logos, no watermark. Save usable project asset.
```

## Revisión visual

Se revisó la portada y administración en Edge a 1440 px y 390 px de ancho, con la API y la base de datos locales. No se encontraron errores de JavaScript ni desbordamiento horizontal de la página. Las tablas y la navegación lateral de celular conservan desplazamiento propio cuando corresponde.
