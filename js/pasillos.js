// En qué pasillo del supermercado está cada cosa. Sin DOM ni red: se prueba con `npm test`.
//
// Se adivina por el nombre. Si no acierta, se elige a mano en el artículo y se recuerda.

/** Los pasillos, en el orden de entrada. Cada tienda puede tener el suyo. */
export const PASILLOS = {
  fruta: 'Fruta y verdura',
  pan: 'Pan y bollería',
  carne: 'Carne y charcutería',
  pescado: 'Pescado',
  lacteos: 'Lácteos y huevos',
  despensa: 'Despensa',
  dulces: 'Desayuno y dulces',
  bebidas: 'Bebidas',
  congelados: 'Congelados',
  higiene: 'Higiene y salud',
  limpieza: 'Limpieza y hogar',
  bebe: 'Bebé',
  mascotas: 'Mascotas',
  otros: 'Otros',
};

// En singular o en plural, con o sin tildes. Varias palabras pesan más que una: «tomate» es
// verdura y «tomate frito», despensa. A igualdad, manda la primera: «yogur de fresa» es lácteo.
const PRODUCTOS = {
  fruta: `fruta, verdura, hortaliza, manzana, pera, plátano, banana, naranja, mandarina, limón, lima, pomelo, uva, fresa, fresón,
    frambuesa, arándano, mora, cereza, picota, ciruela, melocotón, nectarina, paraguaya, albaricoque, níspero, melón, sandía, piña, kiwi,
    mango, papaya, aguacate, higo, granada, caqui, chirimoya, coco, tomate, lechuga, escarola, rúcula, canónigo, espinaca, acelga,
    ensalada, brote, cebolla, cebolleta, ajo, puerro, patata, boniato, zanahoria, pimiento, pepino, calabacín, berenjena, calabaza,
    brócoli, coliflor, col, repollo, lombarda, alcachofa, espárrago, judía verde, haba, guisante, champiñón, seta, apio, nabo, remolacha,
    rábano, jengibre, perejil, cilantro, albahaca, hierbabuena, menta, romero, tomillo, guindilla, endibia, maíz fresco, verdura caldo`,
  pan: `pan, barra, baguete, baguette, chapata, hogaza, mollete, bollo, bollería, cruasán, croissant, napolitana, ensaimada, magdalena, muffin,
    bizcocho, tarta, empanada, tortita trigo, tortilla trigo, tortilla mexicana, fajita, pan pita, pan molde, pan hamburguesa, pan perrito,
    masa pizza, hojaldre, donut, dónut, roscón, palmera chocolate, rosquilla, croqueta fresca`,
  carne: `carne, pollo, pechuga, muslo, contramuslo, alita, pavo, ternera, buey, vaca, cerdo, lomo, solomillo, secreto, presa, costilla, chuleta, chuletón,
    filete, cordero, conejo, pato, hamburguesa, albóndiga, salchicha, chorizo, salchichón, salami, fuet, morcilla, butifarra, longaniza,
    jamón, jamón york, jamón cocido, bacon, beicon, panceta, mortadela, sobrasada, lacón, cecina, embutido, fiambre, paté, foie, choped, carne picada,
    codillo, entrecot, redondo, morcillo, hígado, callos, pincho moruno, taco jamón`,
  pescado: `pescado, marisco, merluza, salmón, bacalao, dorada, lubina, lenguado, rape, trucha, boquerón, sardina, caballa, pez espada, emperador, bonito fresco,
    atún fresco, gamba, langostino, cigala, mejillón, almeja, berberecho fresco, calamar, sepia, pulpo, chipirón, surimi, palito cangrejo, gula, salmón ahumado,
    bacalao desalado, navaja, ostra, bogavante, buey mar`,
  lacteos: `leche, yogur, yogurt, yoghurt, queso, mantequilla, margarina, nata, huevo, cuajada, kéfir, flan, natilla, arroz leche, batido, requesón, mozzarella, mozarela,
    parmesano, ricota, ricotta, mascarpone, queso fresco, queso rallado, queso crema, quesito, bebida avena, bebida soja, bebida almendra, leche avena, leche soja,
    leche almendra, leche coco, postre, crema catalana, actimel, petit suisse, danonino, bífidus, gelatina, tortilla patatas, hummus, humus, guacamole, gazpacho, salmorejo, tofu`,
  despensa: `arroz, pasta, macarrón, espagueti, spaghetti, tallarín, fideo, lasaña, canelón, ravioli, tortellini, cuscús, quinoa, bulgur, lenteja, garbanzo, alubia, judía, judión,
    harina, levadura, pan rallado, aceite, aceituna, oliva, vinagre, sal, azúcar, especia, pimienta, pimentón, orégano, comino, curry, canela, azafrán, colorante, laurel, nuez moscada,
    caldo, sopa, puré, cubito caldo, avecrem, tomate frito, tomate triturado, tomate natural, tomate concentrado, tomate seco, ketchup, mayonesa, mostaza, salsa, soja, salsa soja, tabasco, alioli, pesto,
    atún, bonito, sardina lata, mejillón escabeche, anchoa, berberecho, melva, conserva, lata, maíz, maíz dulce, pimiento piquillo, espárrago blanco, champiñón lata, encurtido, pepinillo,
    alcaparra, patata frita, patatas bolsa, chips, snack, palomita, fruto seco, almendra, nuez, avellana, cacahuete, pistacho, anacardo, pipa, pasa, dátil, ciruela pasa, orejón, picatoste, pico,
    regañá, gofio, sésamo, chía, lino, miso, fabada, cocido, ramen, edulcorante, sacarina, stevia, gelatina polvo, maicena, bicarbonato, tomate bote, garbanzo bote`,
  dulces: `galleta, cereal, muesli, granola, avena, copos avena, chocolate, cacao, colacao, cola cao, nesquik, nocilla, nutella, crema cacao, crema cacahuete, bombón, caramelo, gominola, chuche, chicle, turrón,
    polvorón, mazapán, mermelada, miel, sirope, café, té, infusión, manzanilla, poleo, tila, tostada, biscote, barrita, sobao, helado cucurucho, leche condensada, cápsula café, café soluble, tortita, tortita arroz`,
  bebidas: `agua, refresco, coca cola, cocacola, cola, fanta, naranjada, limonada, tónica, gaseosa, casera, zumo, mosto, cerveza, vino, cava, sidra, champán, vermut, vermú, ginebra, ron, whisky, vodka, licor, tinto verano,
    sangría, aquarius, isotónica, bebida isotónica, bebida energética, red bull, monster, nestea, kombucha, horchata, hielo, pepsi, sprite, seven up, 7up, trina, bitter, tequila, brandy`,
  congelados: `congelado, helado, polo, pizza, croqueta, palito pescado, varita merluza, varitas pescado, rollito primavera, empanadilla, lasaña congelada, patata horno, verdura congelada, menestra, nugget, san jacobo, churro`,
  higiene: `champú, acondicionador, mascarilla pelo, gel, gel ducha, jabón, jabón manos, jabón cuerpo, desodorante, colonia, perfume, crema, crema manos, crema solar, protector solar, body milk, pasta dientes, pasta dental, dentífrico, cepillo dientes, hilo dental,
    enjuague bucal, colutorio, maquinilla, cuchilla, cuchilla afeitar, espuma afeitar, compresa, tampón, salvaslip, algodón, bastoncillo, papel higiénico, pañuelo, clínex, kleenex, tirita, paracetamol, ibuprofeno, aspirina, alcohol,
    agua oxigenada, betadine, suero, venda, gasa, termómetro, preservativo, laca, gomina, espuma pelo, tinte, cera, esmalte, quitaesmalte, maquillaje, desmaquillante, toallita desmaquillante, agua micelar, vaselina, cacao labios, protector labial, peine, vitamina, mascarilla, lentilla, líquido lentillas`,
  limpieza: `detergente, suavizante, lejía, amoniaco, fregasuelos, friegasuelos, limpiacristales, limpiador, quitagrasas, antigrasa, desengrasante, lavavajillas, fairy, sal lavavajillas, abrillantador, pastilla lavavajillas, estropajo, bayeta, fregona, mopa, escoba, recogedor,
    cubo, guante, bolsa basura, bolsa congelar, papel cocina, papel aluminio, papel horno, papel film, film, servilleta, rollo cocina, ambientador, insecticida, antipolillas, antical, quitamanchas, pinza, pila, bombilla, vela, cerilla, mechero, vaso plástico, plato plástico, filtro café, trapo, plumero, desatascador,
    limpiahogar, jabón lagarto, wc, pato wc, toallita limpieza, tupper, táper, palillo, pajita`,
  bebe: `pañal, toallita, toallita bebé, potito, papilla, leche infantil, leche bebé, leche continuación, chupete, biberón, crema pañal, cereales bebé, bebé`,
  mascotas: `pienso, arena gato, arena gatos, comida gato, comida perro, lata gato, lata perro, chuche perro, comida pájaro, alpiste, perro, gato, collar, antiparasitario, whiskas`,
};

const VACIAS = new Set(['de', 'del', 'la', 'el', 'los', 'las', 'con', 'sin', 'para', 'al', 'a', 'y', 'en', 'un', 'una']);

/** Lo que queda igual en «nuez» y «nueces», «leche» y «leches», «pan» y «panes». */
export function raiz(palabra) {
  if (palabra.length <= 3) return palabra;
  const singular = palabra.replace(/e?s$/, '');
  return singular.length > 3 ? singular.replace(/e$/, '').replace(/z$/, 'c') : singular;
}

/** Las palabras que importan, sin tildes y acortadas para que valga igual el singular que el plural. */
function raices(texto) {
  const palabras = texto.toLocaleLowerCase('es').normalize('NFD').replace(/\p{M}/gu, '').match(/[a-z0-9]+/g) ?? [];
  return palabras.filter((p) => !VACIAS.has(p)).map(raiz);
}

const CONOCIDOS = new Map(); // «tomat frito» -> 'despensa'
let masLargo = 1;
for (const [pasillo, lista] of Object.entries(PRODUCTOS)) {
  for (const producto of lista.split(',')) {
    const clave = raices(producto);
    masLargo = Math.max(masLargo, clave.length);
    CONOCIDOS.set(clave.join(' '), pasillo);
  }
}

export function adivinar(texto) {
  const palabras = raices(texto);
  if (palabras.some((p) => p.startsWith('congelad'))) return 'congelados';
  for (let largo = Math.min(masLargo, palabras.length); largo; largo--) {
    for (let i = 0; i + largo <= palabras.length; i++) {
      const pasillo = CONOCIDOS.get(palabras.slice(i, i + largo).join(' '));
      if (pasillo) return pasillo;
    }
  }
  return 'otros';
}

export const pasilloDe = (articulo) => (Object.hasOwn(PASILLOS, articulo.pasillo ?? '') ? articulo.pasillo : adivinar(articulo.texto));

/** Todos los pasillos en el orden de una tienda, que se guarda como «fruta,pan,carne…». */
export function enOrden(guardado = '') {
  const elegidos = new Set(guardado.split(',').filter((p) => Object.hasOwn(PASILLOS, p)));
  return [...elegidos, ...Object.keys(PASILLOS).filter((p) => !elegidos.has(p))];
}

/** [[pasillo, artículos], …], solo con los pasillos que tienen algo. */
export function agrupar(articulos, guardado) {
  const grupos = new Map(enOrden(guardado).map((p) => [p, []]));
  for (const a of articulos) grupos.get(pasilloDe(a)).push(a);
  return [...grupos].filter(([, suyos]) => suyos.length);
}
