// Datos ficticios, los únicos que se usan cuando la IA está activa.
window.DATOS_FICTICIOS = (function () {
  const personas = [['Ana Prueba', 'GG', 'Responsable'], ['Bruno Ejemplo', 'DSI', 'Responsable'], ['Carla Demo', 'DID', 'Responsable'], ['Diego Muestra', 'OCOIM', 'Seguimiento']]
    .map(([nombre, area, papel], i) => ({ id: 'p' + (i + 1), nombre: nombre + ' (ficticio)', areas: [area], papeles: [papel] }));
  const base = (n, titulo, resp, plazo, paso, hito, extra) => Object.assign({
    id: 'e' + n, titulo, area: personas[resp].areas[0], resp: personas[resp].id, seg: 'p4',
    resultado: 'Resultado esperado de ejemplo, sin contenido real.', plazo,
    hitos: [{ t: paso, d: hito }],
    avances: [{ d: -2, tipo: 'avance', texto: 'Avance de ejemplo.', autor: personas[resp].id }],
    situacion: 'curso', importancia: 0, reservado: false, vistas: []
  }, extra || {});
  return {
    origen: 'ficticio', personas,
    encargos: [
      base(1, 'Plan de capacitación interna', 0, -3, 'Presentar el cronograma de cursos', -5, { importancia: 1 }),
      base(2, 'Inventario de equipos informáticos', 1, 12, 'Consolidar la lista por oficina', 2, { situacion: 'trabado', decision: { pregunta: '¿Se incluyen los equipos en préstamo?', opciones: ['Sí', 'No'], autor: 'p2' } }),
      base(3, 'Guía de atención al visitante', 2, 20, 'Redactar el primer borrador', 4, { avances: [] }),
      base(4, 'Archivo digital de actas antiguas', 0, 30, 'Definir qué actas se digitalizan', 6, { reservado: true }),
      base(5, 'Mantenimiento de la sala de reuniones', 1, 8, 'Coordinar fecha con el proveedor', 1, { situacion: 'cumplido', cumplidoD: -1, revisado: false })
    ]
  };
})();
