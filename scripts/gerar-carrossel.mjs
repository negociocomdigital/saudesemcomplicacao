// Gera um carrossel de imagens (Instagram, 1080x1350) para um artigo do blog,
// reaproveitando a imagem de capa e a identidade visual do site (bege,
// verde-sálvia, serifada Playfair Display, pílulas).
//
// Uso:
//   node scripts/gerar-carrossel.mjs <slug>
//   node scripts/gerar-carrossel.mjs --all
//
// Saída: public/carrossel/<slug>/slide-1.jpg, slide-2.jpg, ...
// (fica publicamente acessível em https://saudesemcomplicacao.com.br/carrossel/<slug>/slide-N.jpg
// depois do deploy — necessário para o auto-post futuro via API do Instagram,
// que exige uma URL pública para cada imagem do carrossel.)

import fs from "fs";
import path from "path";
import satoriPkg from "satori";
import { Resvg } from "@resvg/resvg-js";
import matter from "gray-matter";
import sharp from "sharp";

const satori = satoriPkg.default || satoriPkg;

const ARTICLES_DIR = path.join(process.cwd(), "content", "articles");
const OUTPUT_DIR = path.join(process.cwd(), "public", "carrossel");
const WIDTH = 1080;
const HEIGHT = 1350;
const MAX_CONTENT_SLIDES = 6;

// Paleta e tipografia do site (ver app/globals.css, tailwind.config.js)
const CORES = {
  bege: "#FAF6EF",
  salvia: "#8FA98A",
  salviaEscuro: "#728A6E",
  chumbo: "#3E3E3C",
  chumboClaro: "#6B6B68",
  ctaGradInicio: "#3c4f3f",
  ctaGradFim: "#23281f",
};

function carregarFonte(pkg, arquivo) {
  return fs.readFileSync(
    path.join(process.cwd(), "node_modules", "@fontsource", pkg, "files", arquivo)
  );
}

const FONTS = [
  {
    name: "Playfair",
    data: carregarFonte("playfair-display", "playfair-display-latin-700-normal.woff"),
    weight: 700,
    style: "normal",
  },
  {
    name: "Playfair",
    data: carregarFonte("playfair-display", "playfair-display-latin-600-normal.woff"),
    weight: 600,
    style: "normal",
  },
  {
    name: "Inter",
    data: carregarFonte("inter", "inter-latin-400-normal.woff"),
    weight: 400,
    style: "normal",
  },
  {
    name: "Inter",
    data: carregarFonte("inter", "inter-latin-600-normal.woff"),
    weight: 600,
    style: "normal",
  },
  {
    name: "Inter",
    data: carregarFonte("inter", "inter-latin-700-normal.woff"),
    weight: 700,
    style: "normal",
  },
];

function limparMarkdown(texto) {
  return texto
    .replace(/\*\*(.+?)\*\*/g, "$1")
    .replace(/^- /gm, "")
    .replace(/\n+/g, " ")
    .trim();
}

function truncar(texto, max) {
  if (texto.length <= max) return texto;
  return texto.slice(0, max).replace(/\s+\S*$/, "") + "…";
}

function parseSecoes(content) {
  const partes = content.trim().split(/\n(?=## )/);
  const secoes = [];
  for (const parte of partes) {
    const m = parte.match(/^## (.+)\n([\s\S]*)/);
    if (!m) continue;
    secoes.push({
      titulo: m[1].trim(),
      corpo: truncar(limparMarkdown(m[2]), 260),
    });
  }
  return secoes;
}

// O carrossel é conteúdo nacional/genérico: nunca cita cidade nem bairro,
// nem no título nem no conteúdo (isso fica só no blog, para SEO local).
// 1) Seções cujo título é sobre geolocalização não viram slide.
// 2) Qualquer menção de cidade/bairro que sobrar no corpo de uma seção
//    "boa" é removida por segurança (removerGeoDoTexto).
// 3) Se mesmo assim sobrar pouco conteúdo (artigo é local demais), usa
//    override manual com conteúdo genérico (ver SECOES_OVERRIDE) ou, na
//    falta de override, aplica a limpeza de texto nas seções originais
//    como último recurso — nunca deixa o nome da cidade/bairro passar.
// "bairro" sozinho (sem nome próprio junto) NÃO entra aqui — é uma palavra
// genérica, vale em qualquer cidade do Brasil, não é uma referência de
// lugar. O que precisa ficar de fora é a cidade e os bairros específicos.
const REGEX_SECAO_GEO =
  /campinas|cambu[ií]|taquaral|bar[ãa]o geraldo|vila industrial|regi[ãa]o central|unicamp/i;

// Mesmos termos de cima, mas para apagar/substituir dentro do texto
// corrido (não descartar a seção inteira). Frases mais específicas
// primeiro, para não sobrar pedaço solto. Usa lookaround em vez de \b
// porque o \b do JS não reconhece corretamente limite de palavra depois
// de vogal acentuada (ex.: "Cambuí" no fim de frase não fechava com \b).
function wb(pattern) {
  return new RegExp(`(?<![\\p{L}\\p{N}_])${pattern}(?![\\p{L}\\p{N}_])`, "giu");
}

function removerGeoDoTexto(texto) {
  let t = texto
    // "bairro X" (com nome próprio) vira "setor" (mesmo gênero gramatical
    // de "bairro", evita erro de concordância nos adjetivos ao redor).
    // "bairro" sozinho, sem nome de lugar junto, não é tocado — é uma
    // palavra genérica, não uma referência de cidade/bairro específico.
    .replace(wb("bairro (Cambuí|Taquaral|Bar[ãa]o Geraldo|Vila Industrial)"), "setor")
    .replace(wb("na região central de Campinas"), "nessa região")
    .replace(wb("região central de Campinas"), "essa região")
    .replace(wb("perto da Unicamp em Bar[ãa]o Geraldo"), "perto de universidades")
    .replace(wb("em Bar[ãa]o Geraldo"), "")
    .replace(wb("Bar[ãa]o Geraldo"), "esse setor")
    .replace(wb("da Unicamp"), "de universidades")
    .replace(wb("[àa] Unicamp"), "a universidade")
    .replace(wb("Unicamp"), "universidade")
    .replace(wb("no Cambuí"), "")
    .replace(wb("no Taquaral"), "")
    .replace(wb("na Vila Industrial"), "")
    .replace(wb("Vila Industrial"), "esse setor")
    .replace(wb("em Campinas"), "")
    .replace(wb("de Campinas"), "")
    .replace(wb("Cambuí"), "esse setor")
    .replace(wb("Taquaral"), "esse setor")
    .replace(wb("Campinas"), "")
    .replace(wb("[Oo] esse setor"), "esse setor")
    .replace(/\s{2,}/g, " ")
    .replace(/\s+([,.;:!?])/g, "$1")
    .replace(/,\s*,/g, ",")
    .replace(/^[,;\s]+/, "")
    .trim();
  return t.charAt(0).toUpperCase() + t.slice(1);
}

// Alguns artigos são tão hiperlocais (ex.: comparação de bairros) que,
// mesmo filtrando e limpando o texto, não sobra conteúdo genérico de
// qualidade. Para esses, conteúdo próprio do carrossel, escrito do zero
// sem citar nenhum lugar.
const SECOES_OVERRIDE = {
  "marmitas-em-campinas-no-jardim-miriam-como-trocar-potes-com-uma-vizinha-e-variar-o-almoco": [
    {
      titulo: "Como funciona a troca",
      corpo: "Você faz 10 potes de um prato, sua vizinha faz 10 de outro, e cada uma troca 5. As duas ficam com 10 refeições e 2 sabores, cozinhando uma receita só.",
    },
    {
      titulo: "Combine antes de começar",
      corpo: "Porção de 120 g de proteína, custo máximo por pote, alimentos proibidos, tamanho do pote e o dia da troca. Escreva tudo em uma mensagem só.",
    },
    {
      titulo: "Pratos que combinam",
      corpo: "Carne moída com purê e frango com abóbora. Escondidinho de mandioca e almôndega ao molho. Evite salada crua, maionese e fritura.",
    },
    {
      titulo: "Divida o custo",
      corpo: "Com teto de R$ 10 por pote, cada lado gasta até R$ 100. Se um prato sair mais caro, acertem a diferença ou revezem na semana seguinte.",
    },
    {
      titulo: "Cuidados de higiene",
      corpo: "Tábua de carne crua separada, comida pronta no máximo 2 horas fora da geladeira e etiqueta com data e ingredientes. Quem estiver doente pula a semana.",
    },
    {
      titulo: "Comece com 2 potes",
      corpo: "Faça um teste pequeno neste fim de semana. Se os gostos combinarem, passem para 5 potes. Deixe 4 na geladeira e o restante no freezer.",
    },
  ],
  "vender-marmitas-em-campinas-na-vila-31-de-marco-como-montar-o-almoco-de-sabado-por-encomenda": [
    {
      titulo: "Por que vender no sábado",
      corpo: "A família está em casa e sem vontade de cozinhar. Em vez de uma marmita, cada casa pede três ou quatro. Vinte potes podem ser só 6 ou 7 entregas.",
    },
    {
      titulo: "Um prato por semana",
      corpo: "Frango assado com farofa, costelinha com mandioca, lasanha e feijoada. Quatro pratos resolvem o mês e simplificam a compra.",
    },
    {
      titulo: "Pedidos até quinta",
      corpo: "Segunda: envie o prato e o preço. Quarta: mande um lembrete. Quinta, às 20h: feche a lista. Sem Pix, a marmita não entra na produção.",
    },
    {
      titulo: "Quanto sobra",
      corpo: "Com custo de R$ 11 e venda a R$ 24, sobram R$ 13 por marmita. Em 20 unidades, são R$ 260 por sábado, ou R$ 1.040 em quatro.",
    },
    {
      titulo: "Combo para a família",
      corpo: "Quatro marmitas por R$ 90 garantem uma entrega cheia. Outra saída é a travessa de lasanha de 1,5 kg por R$ 85, para 4 pessoas.",
    },
    {
      titulo: "Entregue tudo quente",
      corpo: "Monte por último o que sai por último, use caixa térmica forrada e leve salada e vinagrete em potes frios. Rota de mais de 1 hora pede duas saídas.",
    },
  ],
  "vender-marmitas-em-campinas-no-jardim-capivari-como-montar-o-kit-de-jantar-para-quem-chega-tarde": [
    {
      titulo: "Por que vender jantar",
      corpo: "O almoço já tem muita concorrência: restaurante, refeitório e vale-refeição. À noite, a pessoa está cansada, com fome e sem nada pronto. É aí que o kit resolve.",
    },
    {
      titulo: "O que vai no kit",
      corpo: "Quatro potes, de segunda a quinta: caldo de mandioca com carne, frango desfiado com purê, carne moída com legumes e sopa de feijão com macarrão.",
    },
    {
      titulo: "Porção de jantar",
      corpo: "Use de 350 a 400 g, um pouco menos que no almoço. Pratos úmidos e macios esquentam por igual e ficam prontos em cerca de 5 minutos.",
    },
    {
      titulo: "Quanto cobrar",
      corpo: "Com custo de R$ 10 por pote e venda de R$ 20, o kit sai por R$ 80 e deixa R$ 40. Dez clientes por semana somam R$ 400 de lucro bruto.",
    },
    {
      titulo: "Entregue à noite",
      corpo: "Quem compra jantar não está em casa às 11h. Escolha uma janela fixa, como segunda das 19h às 20h30, e feche os pedidos na sexta.",
    },
    {
      titulo: "Os 10 primeiros clientes",
      corpo: "Fale com vizinhos, comércios que fecham tarde e grupos de moradores. Ofereça primeiro um kit de 2 jantares, para a pessoa provar sem compromisso.",
    },
  ],
  "marmitas-em-campinas-na-cidade-jardim-como-fazer-8-marmitas-fit-em-casa-com-duas-assadeiras": [
    {
      titulo: "O que vai nas assadeiras",
      corpo: "Na primeira, 1,2 kg de sobrecoxa sem osso em cubos. Na segunda, 1 kg de batata e 500 g de cenoura. O brócolis entra só no fim.",
    },
    {
      titulo: "A ordem do forno",
      corpo: "Batata e cenoura entram primeiro, a 200 °C. O frango entra 10 minutos depois. O brócolis vai por último, nos 10 minutos finais.",
    },
    {
      titulo: "Não amontoe a comida",
      corpo: "Tudo precisa ficar em uma camada só. Comida empilhada solta vapor e cozinha em vez de dourar. Troque as assadeiras de altura na metade do tempo.",
    },
    {
      titulo: "1h30 do começo ao fim",
      corpo: "25 minutos de corte e tempero, 45 de forno e 20 para montar e limpar. O arroz cozinha enquanto o forno trabalha.",
    },
    {
      titulo: "Geladeira ou freezer?",
      corpo: "Quatro potes na geladeira, para até 4 dias. Os outros quatro vão para o freezer e descem para a geladeira na noite anterior.",
    },
    {
      titulo: "Dois sabores, um preparo",
      corpo: "Tempere metade do frango com limão e ervas e a outra metade com páprica e alho. O trabalho é o mesmo, e a semana não fica repetida.",
    },
  ],
  "vender-marmitas-em-campinas-no-jardim-londres-como-comecar-com-15-potes-por-semana": [
    {
      titulo: "Por que só 15 potes",
      corpo: "Cabem no freezer de uma geladeira comum e numa compra de cerca de R$ 150. São 3 clientes com plano de 5 marmitas, e, se algo der errado, o prejuízo é pequeno.",
    },
    {
      titulo: "Três pratos bastam",
      corpo: "Cinco potes de cada: frango grelhado com arroz e feijão, carne moída com purê e escondidinho de mandioca. Ingredientes parecidos reduzem compra e desperdício.",
    },
    {
      titulo: "Quanto cobrar",
      corpo: "Com custo médio de R$ 9 por pote e venda de R$ 20 a R$ 22, os 15 potes deixam cerca de R$ 165 de lucro bruto por semana.",
    },
    {
      titulo: "Os 3 primeiros clientes",
      corpo: "Entregue 5 potes de amostra para vizinhos e comerciantes e peça uma opinião sincera. Na semana seguinte, ofereça o plano de 5 potes com entrega grátis.",
    },
    {
      titulo: "Um domingo organizado",
      corpo: "8h: arroz, feijão e purê. 9h: frango e carne moída. 10h: montagem com etiqueta. 11h: potes no freezer e cozinha limpa.",
    },
    {
      titulo: "Quando aumentar",
      corpo: "Só quando sobrar pedido por 3 semanas seguidas. O próximo passo é 25 potes, ainda com 3 pratos. Freezer horizontal, só depois de 40.",
    },
  ],
  "vender-marmitas-em-campinas-na-nova-aparecida-como-organizar-a-entrega-sem-gastar-muito-combustivel": [
    {
      titulo: "Quanto a entrega pesa",
      corpo: "Cinco saídas de 15 km gastam cerca de 7,5 litros por semana. Uma saída de 25 km gasta 2,5 litros. A diferença fica perto de R$ 120 por mês.",
    },
    {
      titulo: "Entregue em dia fixo",
      corpo: "Marmita congelada pode chegar toda de uma vez. Feche os pedidos na sexta, produza no sábado e entregue no domingo à tarde ou na segunda.",
    },
    {
      titulo: "Monte a rota circular",
      corpo: "Liste os endereços, agrupe ruas vizinhas, comece pelo mais longe e venha voltando para casa. Assim você passa por cada rua uma única vez.",
    },
    {
      titulo: "Crie um ponto de retirada",
      corpo: "Pode ser sua casa ou um comércio parceiro, como uma padaria. Ofereça R$ 2 de desconto por pote para quem retira.",
    },
    {
      titulo: "Taxa por distância",
      corpo: "Até 2 km, grátis a partir de 5 potes. De 2 a 5 km, R$ 5. Acima disso, R$ 8 a R$ 10, ou só em pedidos maiores.",
    },
    {
      titulo: "Sacolas na ordem da rota",
      corpo: "Separe as bolsas térmicas na ordem de entrega antes de sair. Cada parada fica mais curta e ninguém procura pedido no porta-malas.",
    },
  ],
  "marmitas-em-campinas-no-jardim-indianopolis-como-organizar-a-semana-de-marmita-fit-para-quem-trabalha-fora": [
    {
      titulo: "2 horas para 5 almoços",
      corpo: "20 minutos de corte e tempero, 60 de forno e fogão ao mesmo tempo, 20 de montagem e 20 de limpeza.",
    },
    {
      titulo: "O que cozinhar no domingo",
      corpo: "800 g de frango ou tilápia, 2 xícaras de arroz, 1 kg de abóbora em cubos e 500 g de vagem ou brócolis. Frango e abóbora vão na mesma assadeira.",
    },
    {
      titulo: "Geladeira ou freezer?",
      corpo: "Segunda, terça e quarta ficam na geladeira. Quinta e sexta vão para o freezer e descem para a geladeira na quarta à noite.",
    },
    {
      titulo: "Como levar no calor",
      corpo: "Use bolsa térmica com gelo reutilizável e guarde na geladeira do trabalho assim que chegar. Fora da refrigeração, não passe de 2 horas.",
    },
    {
      titulo: "Quanto custa a semana",
      corpo: "Cada pote sai por cerca de R$ 9 a R$ 11. A semana completa fica entre R$ 45 e R$ 55, bem menos do que comer fora todo dia.",
    },
    {
      titulo: "Como não enjoar",
      corpo: "Troque a proteína a cada semana, mude o tempero e alterne arroz, batata-doce e mandioca. O roteiro continua o mesmo.",
    },
  ],
  "kafta-de-frango-no-forno-na-marmita-fit-como-fazer-12-espetinhos-para-a-semana": [
    {
      titulo: "O que vai na kafta",
      corpo: "1 kg de peito de frango moído, 1 cebola ralada e bem espremida, hortelã, salsinha, cominho, páprica e 2 colheres de aveia fina para segurar a umidade.",
    },
    {
      titulo: "Modele 12 espetinhos",
      corpo: "Divida a massa em 12 bolas de cerca de 80 g. Com as mãos molhadas, aperte cada uma no palito formando um cilindro alongado.",
    },
    {
      titulo: "Forno a 220 °C",
      corpo: "Asse por 20 minutos em assadeira com papel-manteiga, virando na metade. Mais 5 minutos no grill dão cor sem secar o miolo.",
    },
    {
      titulo: "Como montar o pote",
      corpo: "Metade de acompanhamento, um quarto de kafta e um quarto de legumes. Arroz com lentilha, cuscuz ou batata-doce combinam bem.",
    },
    {
      titulo: "Não deixe ressecar",
      corpo: "Espere 20 minutos antes de tampar e mande 1 colher de molho de iogurte num potinho à parte. Ele devolve a suculência na hora de comer.",
    },
    {
      titulo: "Custo e tempo",
      corpo: "6 marmitas por cerca de R$ 50, pouco mais de R$ 8 cada. Em 1 hora tudo fica pronto: 4 dias na geladeira ou 2 meses no freezer.",
    },
  ],
  "vender-marmitas-em-campinas-no-jardim-ipiranga-como-montar-a-rota-de-entrega-da-semana": [
    {
      titulo: "Divida o bairro em blocos",
      corpo: "Desenhe as ruas num caderno e separe em 3 ou 4 blocos de endereços próximos. Cada cliente novo já entra num bloco, e você sabe onde ele fica na rota.",
    },
    {
      titulo: "Um horário fixo de entrega",
      corpo: "Escolha uma janela só, como 10h30 às 11h30 para almoço, ou um dia fixo para marmitas congeladas da semana. Avise todos os clientes e não abra exceção.",
    },
    {
      titulo: "Feche os pedidos na véspera",
      corpo: "Corte os pedidos até as 20h do dia anterior. Separe as sacolas já na ordem da rota, com a primeira entrega por cima.",
    },
    {
      titulo: "Comece pelo mais longe",
      corpo: "Saia pelo bloco mais distante e volte em direção à sua casa. Se algo atrasar, os clientes mais perto ainda recebem no horário.",
    },
    {
      titulo: "Quantas entregas por hora",
      corpo: "Com blocos e sacolas separadas, dá para fazer de 15 a 20 entregas por hora. Com 5 marmitas congeladas por cliente, são até 100 marmitas numa única saída.",
    },
    {
      titulo: "Cresça perto de quem já compra",
      corpo: "Um cliente novo na mesma rua vale mais que dois espalhados. Ofereça R$ 5 de desconto para quem indicar um vizinho.",
    },
  ],
  "marmitas-em-campinas-no-jardim-novo-cambui-como-organizar-a-semana-morando-em-apartamento-pequeno": [
    {
      titulo: "Cozinhe em duas etapas",
      corpo: "Primeiro o forno: proteína e legumes juntos numa assadeira. Depois o fogão: arroz numa boca e feijão ou molho na outra. A bancada nunca fica lotada.",
    },
    {
      titulo: "Receitas de uma panela só",
      corpo: "Frango assado com batata e cenoura, carne moída com legumes, arroz com frango desfiado. Duas receitas por semana, 4 potes de cada, e você chega a 8 marmitas.",
    },
    {
      titulo: "Potes retangulares e iguais",
      corpo: "Pote redondo desperdiça espaço nos cantos. Potes retangulares de 500 ml, do mesmo modelo, empilham no armário e no freezer sem bagunça.",
    },
    {
      titulo: "Congele deitado",
      corpo: "Freezer de geladeira tem de 50 a 80 litros. Congele parte das porções em saco de congelamento, deitadas, e guarde em pé como livros na prateleira.",
    },
    {
      titulo: "Geladeira até quarta, freezer depois",
      corpo: "Na geladeira a marmita dura até 4 dias. As de quinta e sexta vão para o freezer e descem para a geladeira na noite anterior.",
    },
    {
      titulo: "Louça e cheiro sob controle",
      corpo: "Lave tudo enquanto o forno trabalha e, no fim, sobram só as assadeiras. Abra a janela desde o começo e prefira assar a fritar.",
    },
  ],
  "vale-a-pena-vender-marmitas-em-campinas-em-dia-de-jogo-da-ponte-preta-e-do-guarani": [
    {
      titulo: "Quem compra marmita em dia de jogo",
      corpo: "Não é o torcedor. Quem compra é quem trabalha horas no entorno do estádio: seguranças, funcionários de bares, equipes de estacionamento e ambulantes que chegam cedo e não podem sair do posto.",
    },
    {
      titulo: "Venda por encomenda, não na sorte",
      corpo: "Chegar com 30 marmitas sem pedido é arriscado: com chuva ou público menor, você volta com metade. Feche com os encarregados das equipes durante a semana.",
    },
    {
      titulo: "O que levar no cardápio",
      corpo: "Comida que aguenta horas na bolsa térmica: arroz, feijão e carne de panela, macarrão com frango, escondidinho e uma opção fit. Leve talher descartável e guardanapo.",
    },
    {
      titulo: "Quanto dá para ganhar",
      corpo: "Cobrando de R$ 18 a R$ 22, com custo de R$ 9 por marmita, 25 unidades rendem uns R$ 250 a R$ 300 por jogo. Com 3 ou 4 jogos no mês, é um bom reforço no caixa.",
    },
    {
      titulo: "Entregue com folga de horário",
      corpo: "O trânsito em volta do estádio fecha cedo. Confirme os pedidos na véspera, entregue 3 horas antes da partida e receba tudo antes, via Pix.",
    },
    {
      titulo: "Transforme o jogo em cliente fixo",
      corpo: "Quem trabalha no bar ou no estacionamento do entorno está ali a semana toda. Deixe o cardápio semanal junto com o pedido e venda de terça a sexta.",
    },
  ],
  "como-vender-marmitas-em-campinas-para-quem-mora-em-sumare-e-trabalha-na-cidade": [
    {
      titulo: "Quem é esse cliente",
      corpo: "Mora numa cidade vizinha e passa de 40 minutos a mais de 1 hora no trajeto até o trabalho. Sai às 6h30, volta depois das 19h e gasta de R$ 25 a R$ 35 por dia com almoço.",
    },
    {
      titulo: "Kit semanal em vez de entrega diária",
      corpo: "Uma retirada por semana por cliente, produção concentrada num só dia e pagamento antecipado. O cliente leva o kit e guarda no freezer ou na geladeira do trabalho.",
    },
    {
      titulo: "Ponto de retirada no caminho dele",
      corpo: "Perto do terminal de ônibus, na saída da empresa ou num comércio parceiro do bairro onde ele mora. Horário fixo, como segunda das 7h às 8h, quase não tem falta.",
    },
    {
      titulo: "Monte dois kits simples",
      corpo: "Kit 5 para o almoço de segunda a sexta, de R$ 105 a R$ 115. Kit 10 para almoço e jantar, de R$ 200 a R$ 220. Inclua sempre uma opção fit e um prato com feijão.",
    },
    {
      titulo: "Sempre congelado no trajeto",
      corpo: "O kit passa até uma hora na bolsa. Entregue congelado, nunca só resfriado, e ofereça uma bolsa térmica simples na primeira compra.",
    },
    {
      titulo: "Quanto dá para ganhar",
      corpo: "Kit de 5 a R$ 110 com custo de R$ 10 por marmita deixa uns R$ 60 de margem. Com 15 clientes fixos, o lucro mensal fica perto de R$ 3.000 com um dia de produção.",
    },
  ],
  "vender-marmitas-em-campinas-na-vila-proost-de-souza-como-fechar-os-primeiros-clientes-fixos": [
    {
      titulo: "Quem compra marmita no bairro",
      corpo: "Casais que trabalham fora, idosos que moram sozinhos, funcionários do comércio de rua e quem mora de aluguel em quarto ou kitnet. Famílias preferem pacote congelado; o comércio quer marmita do dia.",
    },
    {
      titulo: "Como conseguir os primeiros pedidos",
      corpo: "Comece num raio de 1 km de casa: cardápio impresso em 50 casas, amostras em 3 ou 4 comércios e uma postagem por semana no grupo de moradores, sempre no mesmo dia.",
    },
    {
      titulo: "De pedido avulso a cliente fixo",
      corpo: "Ofereça pacote com preço menor que o avulso. Exemplo: avulsa a R$ 24, pacote de 10 congeladas por R$ 210. O cliente economiza R$ 30 e você garante a venda da semana.",
    },
    {
      titulo: "Quanto rendem 15 clientes fixos",
      corpo: "15 clientes com 10 marmitas por semana somam 150 potes. Com custo de R$ 10 e preço médio de R$ 21, o lucro bruto passa de R$ 1.600 por semana.",
    },
    {
      titulo: "Entrega com dia e rota fixos",
      corpo: "Defina um dia de entrega, faça a rota sempre na mesma ordem e use bolsa térmica com gelo. Nas primeiras semanas, dá para entregar a pé ou de bicicleta.",
    },
    {
      titulo: "Erros que travam o crescimento",
      corpo: "Divulgar para a cidade inteira antes de dominar o bairro, mudar o dia de entrega toda semana, cardápio com opções demais e não anotar quem comprou o quê.",
    },
  ],
  "marmitas-em-campinas-no-jardim-sao-gabriel-como-organizar-a-semana-de-quem-trabalha-fora": [
    {
      titulo: "Por que cozinhar no domingo",
      corpo: "Quem sai cedo e volta depois das 19h não tem energia para cozinhar todo dia. Um prato executivo perto do trabalho custa de R$ 30 a R$ 40; a marmita feita em casa sai por cerca de R$ 12.",
    },
    {
      titulo: "Quantas marmitas preparar",
      corpo: "Só almoço: 5 potes. Almoço e jantar: 10 potes. Segunda a quarta ficam na geladeira; quinta e sexta vão para o freezer e descongelam na geladeira na noite anterior.",
    },
    {
      titulo: "A regra dos três grupos",
      corpo: "Metade do pote com legumes, um quarto com proteína e um quarto com carboidrato. Faça duas proteínas diferentes no mesmo dia para não enjoar no meio da semana.",
    },
    {
      titulo: "Tudo pronto em 2 horas",
      corpo: "Comece pelo arroz e pela batata-doce, asse os legumes numa assadeira só, grelhe as proteínas e lave a louça enquanto tudo cozinha. Depois é só porcionar e fechar os potes.",
    },
    {
      titulo: "Quanto tempo cada marmita dura",
      corpo: "Na geladeira, de 3 a 4 dias em pote bem fechado. No freezer, até 3 meses. O que for comido depois de quarta vai direto para o congelador no mesmo dia.",
    },
    {
      titulo: "Quanto dá para economizar",
      corpo: "Almoço fora a R$ 32 por dia dá cerca de R$ 700 por mês. Marmita em casa fica perto de R$ 260. A diferença passa de R$ 400 por mês, só no almoço.",
    },
  ],
  "vale-a-pena-vender-marmitas-em-campinas-no-parque-oziel": [
    {
      titulo: "Quem compra marmita em bairro popular",
      corpo: "Quem trabalha fora o dia todo, famílias que querem folga da cozinha no domingo e idosos que moram sozinhos. Esse público valoriza preço justo e porção bem servida.",
    },
    {
      titulo: "Quanto cobrar sem afastar o cliente",
      corpo: "Uma faixa de R$ 15 a R$ 20 funciona bem. Com custo de R$ 7 a R$ 8 por marmita e 20 vendas por dia, o lucro bruto chega perto de R$ 3.000 no mês.",
    },
    {
      titulo: "Cardápio com cara de almoço de casa",
      corpo: "Arroz, feijão, bife acebolado e salada, frango assado com farofa, macarrão com carne moída e feijoada simples na sexta. Kit de 5 congeladas garante venda no começo da semana.",
    },
    {
      titulo: "Divulgação boca a boca",
      corpo: "Dê amostras para vizinhos e comerciantes, deixe cardápio impresso no mercadinho e no salão de beleza e monte uma lista de transmissão com o cardápio da semana.",
    },
    {
      titulo: "Retirada com horário fixo",
      corpo: "No começo, combine retirada na sua porta das 11h às 12h30. Entrega só para pedidos maiores, concentrando tudo na mesma rua ou quadra.",
    },
    {
      titulo: "Erros que derrubam as vendas",
      corpo: "Cobrar preço de bairro nobre, diminuir a porção para aumentar a margem, não ter horário fixo e mudar o cardápio todo dia.",
    },
  ],
  "marmitas-em-campinas-para-quem-mora-na-vila-uniao-como-organizar-a-semana-com-freezer-pequeno": [
    {
      titulo: "Freezer pequeno tem limite real",
      corpo: "O freezer da geladeira comum também guarda gelo e carne crua. Na prática, sobra lugar para 6 a 10 marmitas sem atrapalhar a circulação do ar frio.",
    },
    {
      titulo: "O formato do pote muda tudo",
      corpo: "Potes redondos cabem 5 a 6. Retangulares de 500 ml empilhados cabem 8 a 10. Saquinhos achatados para feijão e sopa cabem até 12, guardados em pé.",
    },
    {
      titulo: "Dois preparos por semana",
      corpo: "No domingo, faça 2 pratos e monte 8 marmitas: 3 na geladeira e 5 no freezer. Na quarta, um preparo rápido de 30 minutos completa a semana.",
    },
    {
      titulo: "Pratos que ocupam menos espaço",
      corpo: "Carne moída com legumes e arroz, frango desfiado com purê, escondidinho em pote raso e macarrão ao forno em porção individual.",
    },
    {
      titulo: "Compre só o que vai cozinhar",
      corpo: "Com freezer pequeno, não vale estocar carne crua. Compre o suficiente para os dois preparos e cozinhe no mesmo dia.",
    },
    {
      titulo: "Erros que lotam o freezer",
      corpo: "Encher até a porta, usar potes redondos, congelar comida ainda quente e esquecer de etiquetar com a data.",
    },
  ],
  "vale-a-pena-vender-marmitas-em-campinas-na-vila-nova": [
    {
      titulo: "Bairro misto tem dois públicos",
      corpo: "Moradores querem kit semanal congelado com comida de casa. Quem trabalha nas lojas e oficinas da região quer marmita do dia, com preço justo e entrega no horário do almoço.",
    },
    {
      titulo: "Quanto cobrar em bairro de classe média",
      corpo: "Marmita do dia de R$ 20 a R$ 24, kit de 5 congeladas por R$ 95 a R$ 110 e kit de 10 por R$ 175 a R$ 200. Com custo de R$ 9 a R$ 10 por pote, dá para passar de R$ 1.300 de margem por mês.",
    },
    {
      titulo: "Como conseguir os primeiros clientes",
      corpo: "Para moradores, degustação para 5 casas da sua rua. Para o comércio, leve 3 marmitas de amostra numa segunda e deixe o cardápio com o gerente. Uma loja com 5 funcionários já vale uma rota.",
    },
    {
      titulo: "Cardápio que agrada os dois públicos",
      corpo: "Frango assado com arroz e feijão, carne de panela, escondidinho, strogonoff de frango e uma opção fit. No kit congelado, nada de fritura nem salada crua.",
    },
    {
      titulo: "Separe as entregas por público",
      corpo: "Marmita do dia entre 11h30 e 12h30, com rota fixa pelas lojas. Kit congelado no domingo à tarde ou segunda à noite, na casa do cliente. Assim você não produz tudo no mesmo dia.",
    },
    {
      titulo: "Cuidados antes de começar",
      corpo: "Confira as regras da prefeitura para vender comida feita em casa, etiquete todos os potes com data e validade e feche os pedidos com antecedência para produzir só o que foi vendido.",
    },
  ],
  "vale-a-pena-vender-marmitas-em-campinas-no-jardim-amazonas": [
    {
      titulo: "Quem compra marmita em bairro residencial",
      corpo: "Casais que trabalham fora o dia todo, famílias com filhos pequenos, idosos que moram sozinhos e quem trabalha em home office. Esse público prefere comida de casa, sem invenção.",
    },
    {
      titulo: "Quanto cobrar em bairro de classe média",
      corpo: "Avulsa de 350 g de R$ 20 a R$ 25, kit de 5 por R$ 95 a R$ 115 e kit de 10 por R$ 180 a R$ 210. Com custo de R$ 9 por pote, 12 kits de 10 por mês rendem cerca de R$ 1.200 de lucro bruto.",
    },
    {
      titulo: "Como conseguir os primeiros clientes",
      corpo: "Entre no grupo de moradores, ofereça degustação para 5 vizinhos, deixe cardápio na padaria e na farmácia e dê uma marmita grátis para cada indicação. Os 10 primeiros clientes costumam vir em 3 a 6 semanas.",
    },
    {
      titulo: "Entrega em dia fixo e rota por rua",
      corpo: "Para famílias, domingo à tarde ou segunda à noite funcionam bem. Faça a rota sempre na mesma ordem: em um bairro compacto, 30 a 40 minutos cobrem até 15 entregas.",
    },
    {
      titulo: "Cardápio de comida de casa",
      corpo: "Carne de panela, frango assado com arroz e feijão, escondidinho, strogonoff de frango e uma opção fit. Mantenha de 6 a 8 pratos e troque um por mês.",
    },
    {
      titulo: "Cuidados antes de começar",
      corpo: "Confira as regras da prefeitura para vender comida feita em casa, etiquete todos os potes com data e validade e feche os pedidos até sexta para produzir só o que já foi vendido.",
    },
  ],
  "marmitas-em-campinas-para-quem-trabalha-no-centro-como-organizar-a-semana-sem-comer-na-rua": [
    {
      titulo: "Quanto custa almoçar fora todo dia",
      corpo: "Um almoço por quilo ou prato feito sai de R$ 25 a R$ 35. Em 22 dias úteis, são até R$ 770 por mês. Com marmita feita em casa, o mesmo mês sai entre R$ 180 e R$ 260.",
    },
    {
      titulo: "O preparo da semana em 2 horas",
      corpo: "Feijão na pressão, frango no forno, arroz, legumes no vapor por 3 a 4 minutos e montagem em fileira. Deixe 3 marmitas na geladeira e congele 2 para quinta e sexta.",
    },
    {
      titulo: "Cardápio que aguenta o dia no trabalho",
      corpo: "Arroz, feijão e frango assado; carne moída com abobrinha; escondidinho de frango; macarrão integral com carne; omelete de forno com batata-doce. Duas proteínas na semana já bastam.",
    },
    {
      titulo: "Como levar no ônibus sem vazar",
      corpo: "Use pote com tampa de travas e borracha de vedação, leve em bolsa térmica com gelo reutilizável, sempre em pé, e deixe molhos em um pote pequeno separado.",
    },
    {
      titulo: "Quanto tempo a marmita aguenta fora da geladeira",
      corpo: "Sem refrigeração, o limite seguro é de cerca de 2 horas. Na bolsa térmica com gelo, de 4 a 5 horas. Se o trabalho tiver geladeira, guarde assim que chegar.",
    },
    {
      titulo: "Quanto tempo você ganha por semana",
      corpo: "Sair, andar até o restaurante, pegar fila e voltar toma cerca de 50 minutos. Com marmita, são 20 minutos. Quase 2 horas e meia livres por semana.",
    },
  ],
  "vale-a-pena-vender-marmitas-em-campinas-no-bonfim": [
    {
      titulo: "Bairro residencial vende por relacionamento, não por impulso",
      corpo: "Em bairros residenciais tradicionais, pouca gente compra marmita por impulso na rua. O que funciona é cliente fixo: gente que conhece quem cozinha, confia no preparo e pede toda semana.",
    },
    {
      titulo: "Quem costuma comprar marmita nesse tipo de bairro",
      corpo: "Idosos que moram sozinhos e não querem cozinhar todo dia, casais que trabalham fora e chegam tarde e famílias que querem resolver o almoço das crianças durante a semana.",
    },
    {
      titulo: "Comida caseira ganha de comida diferente",
      corpo: "Arroz, feijão, carne de panela, frango assado e legumes cozidos são o que esse público procura. Para idosos, uma linha de porção menor, de 300 g, e comida bem macia abre um público novo.",
    },
    {
      titulo: "Kit semanal vende mais que marmita avulsa",
      corpo: "Um kit de 5 marmitas congeladas por R$ 110 é mais fácil de vender que unidades soltas e garante que o cliente volte na semana seguinte. Com 10 clientes fixos, são 50 marmitas garantidas por semana.",
    },
    {
      titulo: "Boca a boca vale mais que anúncio",
      corpo: "Deixe amostras em padarias e mercadinhos do bairro, ofereça degustação para vizinhos, participe de grupos de moradores e dê uma marmita grátis por indicação. Confiança é o que faz esse cliente ficar por anos.",
    },
    {
      titulo: "Entrega em dia fixo e rota única",
      corpo: "Defina um dia fixo de entrega, como segunda de manhã, e monte uma rota só. Entregar tudo de uma vez corta custo de combustível e tempo, e o cliente já se organiza esperando o kit.",
    },
  ],
  "melhores-bairros-para-vender-marmitas-em-campinas": [
    {
      titulo: "O que faz uma região ter mais procura por marmita pronta",
      corpo: "Regiões com escritórios, consultórios e um público de rotina corrida costumam ter mais procura constante por marmita pronta. Marmita fit e gourmet tendem a ter mais espaço onde o poder de compra sustenta um ticket médio mais alto.",
    },
    {
      titulo: "Público universitário busca preço acessível e porção generosa",
      corpo: "Perto de faculdades, o público costuma buscar marmita com preço mais em conta e porções generosas, priorizando praticidade e economia em vez de um cardápio muito elaborado. Boa demanda para entregas recorrentes durante a semana de aula.",
    },
    {
      titulo: "Áreas com condomínios pedem embalagem mais caprichada",
      corpo: "Regiões com muitos condomínios costumam ter público que busca praticidade no dia a dia sem abrir mão de qualidade — bom potencial para marmita fit e congelada premium, com embalagem mais cuidada e cardápio variado.",
    },
    {
      titulo: "Regiões comerciais competem com restaurante por quilo",
      corpo: "Vale mirar quem não tem tempo de voltar pra casa no horário de almoço. A concorrência com restaurante por quilo é maior nessas áreas, então o diferencial da marmita costuma ser vir pronta, sem fila e sem espera.",
    },
    {
      titulo: "Comece em 1 ou 2 regiões antes de expandir",
      corpo: "No início, focar em poucas regiões facilita a logística de entrega e ajuda a construir uma base de clientes fixos mais rápido. Expandir costuma fazer sentido só depois que a demanda na primeira região já está estável.",
    },
    {
      titulo: "Como testar a demanda antes de produzir volume",
      corpo: "Grupos de WhatsApp e Facebook locais são uma boa forma de testar o interesse antes de produzir um volume grande. Postar um cardápio simples com preço e perguntar quem teria interesse já dá uma ideia real da demanda.",
    },
  ],
  "como-fazer-marmita-fit-em-casa-para-vender-no-cambui": [
    {
      titulo: "Escolha um público que já busca praticidade",
      corpo: "Foque em atender quem já busca opções fit e valoriza praticidade no dia a dia — gente que trabalha fora e não tem tempo pra cozinhar. Isso facilita apresentar a marmita fit como solução, sem precisar convencer sobre o valor da alimentação saudável.",
    },
    {
      titulo: "Passo a passo para montar o cardápio inicial",
      corpo: "Escolha 3 a 4 opções de proteína para variar durante a semana. Defina porções fixas, com balança na primeira semana até pegar o olho. Inclua sempre um vegetal cozido ou salada como acompanhamento. Teste o cardápio em você mesmo antes de vender.",
    },
    {
      titulo: "Como embalar para passar aparência profissional",
      corpo: "Potes transparentes, bem fechados e com etiqueta simples e legível (nome do prato, data e validade) já elevam a percepção de qualidade sem custo alto. Evite embalagens amassadas ou com sobra de vapor.",
    },
    {
      titulo: "Como definir um preço justo para o seu público",
      corpo: "Comece com um preço justo pelo custo, teste a aceitação com os primeiros clientes e ajuste aos poucos, sem casas decimais complicadas. Clientes que valorizam apresentação e sabor costumam aceitar pagar um pouco mais por isso.",
    },
    {
      titulo: "Defina tudo antes de começar a divulgar",
      corpo: "Ter o cardápio, a embalagem e o preço definidos antes de divulgar evita ajustes constantes logo no início e passa mais confiança para os primeiros clientes decidirem repetir o pedido.",
    },
  ],
  "vale-a-pena-vender-marmitas-em-campinas-no-castelo": [
    {
      titulo: "Bairro residencial compra por confiança",
      corpo: "Em bairros de casas, com famílias estabelecidas e muitos aposentados, pouca gente compra marmita por impulso. Quando um vizinho aprova, a indicação corre rápido e vira cliente fixo.",
    },
    {
      titulo: "Comida com gosto de almoço de casa",
      corpo: "Marmita congelada caseira, com arroz, feijão e mistura, vende mais que pratos diferentões. Pacotes de 7 ou 10 unidades e porções de 300 a 350 g para idosos funcionam muito bem.",
    },
    {
      titulo: "Divulgação de porta em porta",
      corpo: "Onde o movimento de rua é baixo, aposte em grupos de moradores, cartazes na padaria e na farmácia e degustação para vizinhos. Três marmitas grátis para uma vizinha conhecida valem mais que panfleto.",
    },
    {
      titulo: "Pacote vende mais que unidade",
      corpo: "Uma marmita de 350 g costuma vender entre R$ 18 e R$ 22. Um pacote de 10 por R$ 190 é mais atraente que R$ 20 a unidade e garante a venda da semana inteira.",
    },
    {
      titulo: "Teste a demanda em 3 semanas",
      corpo: "Semana 1: degustação para 10 vizinhos. Semana 2: pacote de 5 com preço de lançamento. Semana 3: veja quantos voltaram. Se 4 clientes repetirem, a região tem demanda.",
    },
    {
      titulo: "Entrega em dia fixo e rota curta",
      corpo: "Defina um ou dois dias fixos de entrega, como terça e sexta. Numa região compacta, uma única saída atende vários clientes e o cliente já sabe quando esperar.",
    },
  ],
  "como-vender-marmitas-em-campinas-para-quem-trabalha-no-polo-ciatec": [
    {
      titulo: "Polos de empresas são ótimos para marmita",
      corpo: "Em polos empresariais afastados, os restaurantes exigem carro ou aplicativo e o trânsito come parte do intervalo. Uma marmita pronta, esquentada na copa, resolve o almoço sem estresse.",
    },
    {
      titulo: "Comece pelas empresas menores",
      corpo: "Empresas com 15 a 40 funcionários são mais fáceis de acessar. Fale com o RH ou o responsável pelo escritório e proponha uma degustação gratuita numa sexta-feira.",
    },
    {
      titulo: "Cardápio leve e fixo",
      corpo: "Frango grelhado com arroz integral, carne de panela com purê, uma opção vegetariana e um prato de conforto na sexta. Mantenha 5 opções fixas e troque só uma ou duas por mês.",
    },
    {
      titulo: "Quanto dá para lucrar",
      corpo: "Com custo de R$ 11 e venda a R$ 26, o lucro fica em R$ 15 por marmita. Com 30 marmitas por dia em duas empresas, são R$ 450 de lucro por dia útil.",
    },
    {
      titulo: "Entrega até as 11h, sem atraso",
      corpo: "Feche os pedidos até domingo, entregue tudo antes das 11h, etiquete cada marmita com o nome do cliente e combine com a recepção onde deixar a caixa térmica.",
    },
    {
      titulo: "Pacote flexível para quem é híbrido",
      corpo: "Quem vai ao escritório só alguns dias escolhe as datas de entrega no pedido. Nos dias em casa, leva marmitas congeladas extras na sexta, e você mantém o mesmo volume.",
    },
  ],
  "vale-a-pena-vender-marmitas-em-campinas-no-jardim-ipaussurama": [
    {
      titulo: "Bairro popular compra preço justo e porção farta",
      corpo: "Em bairros residenciais populosos, com muitas famílias e comércio de rua, o cliente valoriza comida caseira bem servida e entrega no horário. Cardápio sofisticado não é prioridade.",
    },
    {
      titulo: "Comece pelo comércio da avenida",
      corpo: "Funcionários de mercados, farmácias e lojas não podem sair para almoçar. Um único mercado pode render de 5 a 10 pedidos por dia.",
    },
    {
      titulo: "Quanto cobrar e quanto sobra",
      corpo: "Se o prato feito da região custa R$ 22, venda a marmita entregue por R$ 18 a R$ 20. Com custo de R$ 9 a R$ 10, 25 vendas por dia deixam perto de R$ 230 de lucro bruto.",
    },
    {
      titulo: "O que vende mais",
      corpo: "Arroz, feijão, bife acebolado e salada. Frango assado com farofa. Carne de panela com mandioca. E um prato especial na sexta para criar expectativa na semana.",
    },
    {
      titulo: "Como conseguir os primeiros clientes",
      corpo: "Leve 10 marmitas de degustação ao comércio, entregue o cardápio da semana e ofereça R$ 2 de desconto para quem fechar pacote de 5 dias.",
    },
    {
      titulo: "Rota dividida, entrega sem atraso",
      corpo: "Primeiro o comércio, entre 11h e 11h45. Depois as residências, até 12h30. Caixa térmica e etiqueta com o nome de cada cliente.",
    },
  ],
  "vale-a-pena-vender-marmitas-em-campinas-no-jardim-leonor": [
    {
      titulo: "Quem compra marmita em bairro residencial",
      corpo: "Casais que trabalham fora e chegam tarde, idosos que moram sozinhos e famílias que querem jantar pronto de segunda a quinta. Pouco comércio de refeição por perto ajuda a venda.",
    },
    {
      titulo: "Marmita congelada funciona melhor",
      corpo: "Na hora do almoço as pessoas estão fora de casa. O kit semanal resolve: você entrega uma vez por semana e o cliente tem a semana inteira garantida.",
    },
    {
      titulo: "Quanto cobrar em bairro de renda média",
      corpo: "Marmita avulsa de R$ 22 a R$ 28, kit de 5 por R$ 110 a R$ 130 e kit de 10 por R$ 200 a R$ 240. Com 12 kits de 10 por mês, o faturamento passa de R$ 2.400.",
    },
    {
      titulo: "Boca a boca vale mais que rede social",
      corpo: "Entre nos grupos de moradores, deixe cardápio em padarias e farmácias, ofereça degustação para 5 vizinhos e peça para cada cliente indicar um conhecido.",
    },
    {
      titulo: "Entrega em rota curta e horário fixo",
      corpo: "Separe as entregas por rua. Idosos costumam preferir receber de manhã, e casais preferem à noite. Uma rota de 40 minutos cobre um bairro pequeno.",
    },
    {
      titulo: "Cardápio de comida de casa",
      corpo: "Carne de panela com legumes, frango assado com arroz e feijão, escondidinho de carne e sopa nos meses frios. Mantenha 6 a 8 opções e troque uma por mês.",
    },
  ],
};

// Mostrado no selo do slide de capa — nunca o nome da categoria quando
// ele cita cidade (ex.: "Marmitas em Campinas").
const CATEGORIA_CARROSSEL = {
  "Marmitas em Campinas": "Venda de Marmitas",
};

function obterSecoesCarrossel(slug, content) {
  if (SECOES_OVERRIDE[slug]) return SECOES_OVERRIDE[slug];

  const todas = parseSecoes(content);
  const semGeo = todas.filter((s) => !REGEX_SECAO_GEO.test(s.titulo));
  const base = semGeo.length >= 3 ? semGeo : todas;
  if (semGeo.length < 3) {
    console.log(
      `AVISO ${slug} — poucas seções sem geo (${semGeo.length}); aplicando limpeza de texto nas seções originais. Considere adicionar um SECOES_OVERRIDE para esse artigo.`
    );
  }
  return base.map((s) => ({
    titulo: removerGeoDoTexto(s.titulo),
    corpo: removerGeoDoTexto(s.corpo),
  }));
}

async function baixarImagemBase64(url) {
  // A Pollinations às vezes responde 429/HTML quando recebe muitas requisições
  // seguidas; sem checar isso, o satori quebra com "a is not iterable".
  for (let tentativa = 1; tentativa <= 5; tentativa++) {
    const res = await fetch(url);
    const contentType = res.headers.get("content-type") || "";
    if (res.ok && contentType.startsWith("image/")) {
      const buf = Buffer.from(await res.arrayBuffer());
      return `data:${contentType};base64,${buf.toString("base64")}`;
    }
    await new Promise((r) => setTimeout(r, 10000 * tentativa));
  }
  throw new Error(`imagem de capa indisponível: ${url}`);
}

function pillBadge(texto, { bg, color }) {
  return {
    type: "div",
    props: {
      style: {
        display: "flex",
        alignSelf: "flex-start",
        backgroundColor: bg,
        color,
        fontFamily: "Inter",
        fontWeight: 700,
        fontSize: 26,
        letterSpacing: 1,
        textTransform: "uppercase",
        padding: "12px 28px",
        borderRadius: 999,
      },
      children: texto,
    },
  };
}

function slideCapa({ imagemBase64, categoria, titulo }) {
  return {
    type: "div",
    props: {
      style: {
        display: "flex",
        position: "relative",
        width: WIDTH,
        height: HEIGHT,
        backgroundColor: CORES.chumbo,
      },
      children: [
        {
          type: "img",
          props: {
            src: imagemBase64,
            style: {
              position: "absolute",
              top: 0,
              left: 0,
              width: WIDTH,
              height: HEIGHT,
              objectFit: "cover",
            },
          },
        },
        {
          type: "div",
          props: {
            style: {
              display: "flex",
              position: "absolute",
              left: 0,
              right: 0,
              bottom: 0,
              height: HEIGHT * 0.58,
              background:
                "linear-gradient(to top, rgba(20,22,18,0.92) 10%, rgba(20,22,18,0.55) 60%, rgba(20,22,18,0) 100%)",
            },
          },
        },
        {
          type: "div",
          props: {
            style: { display: "flex", position: "absolute", top: 64, left: 64 },
            children: pillBadge(categoria, {
              bg: "rgba(250,246,239,0.92)",
              color: CORES.salviaEscuro,
            }),
          },
        },
        {
          type: "div",
          props: {
            style: {
              display: "flex",
              flexDirection: "column",
              position: "absolute",
              left: 64,
              right: 64,
              bottom: 72,
            },
            children: [
              {
                type: "div",
                props: {
                  style: {
                    display: "flex",
                    color: "#FFFFFF",
                    fontFamily: "Playfair",
                    fontWeight: 700,
                    fontSize: 66,
                    lineHeight: 1.15,
                  },
                  children: titulo,
                },
              },
              {
                type: "div",
                props: {
                  style: {
                    display: "flex",
                    marginTop: 28,
                    color: CORES.salvia,
                    fontFamily: "Inter",
                    fontWeight: 600,
                    fontSize: 28,
                  },
                  children: "Saúde Sem Complicação",
                },
              },
            ],
          },
        },
      ],
    },
  };
}

function slideConteudo({ categoria, secaoTitulo, secaoCorpo, pagina, totalPaginas }) {
  return {
    type: "div",
    props: {
      style: {
        display: "flex",
        position: "relative",
        width: WIDTH,
        height: HEIGHT,
        backgroundColor: CORES.bege,
      },
      children: [
        {
          type: "div",
          props: {
            style: {
              display: "flex",
              position: "absolute",
              top: 0,
              bottom: 0,
              left: 0,
              width: 14,
              background: `linear-gradient(${CORES.salvia}, ${CORES.salviaEscuro})`,
            },
          },
        },
        {
          type: "div",
          props: {
            style: {
              display: "flex",
              flexDirection: "column",
              position: "absolute",
              top: 100,
              left: 90,
              right: 90,
              bottom: 110,
            },
            children: [
              pillBadge(categoria, {
                bg: "rgba(143,169,138,0.14)",
                color: CORES.salviaEscuro,
              }),
              {
                type: "div",
                props: {
                  style: {
                    display: "flex",
                    marginTop: 48,
                    color: CORES.chumbo,
                    fontFamily: "Playfair",
                    fontWeight: 700,
                    fontSize: 58,
                    lineHeight: 1.2,
                  },
                  children: secaoTitulo,
                },
              },
              {
                type: "div",
                props: {
                  style: {
                    display: "flex",
                    marginTop: 40,
                    color: CORES.chumbo,
                    fontFamily: "Inter",
                    fontWeight: 400,
                    fontSize: 36,
                    lineHeight: 1.5,
                  },
                  children: secaoCorpo,
                },
              },
            ],
          },
        },
        {
          type: "div",
          props: {
            style: {
              display: "flex",
              position: "absolute",
              left: 90,
              bottom: 56,
              color: CORES.chumboClaro,
              fontFamily: "Inter",
              fontWeight: 600,
              fontSize: 26,
            },
            children: "Saúde Sem Complicação",
          },
        },
        {
          type: "div",
          props: {
            style: {
              display: "flex",
              position: "absolute",
              right: 90,
              bottom: 56,
              color: CORES.chumboClaro,
              fontFamily: "Inter",
              fontWeight: 600,
              fontSize: 26,
            },
            children: `${pagina}/${totalPaginas}`,
          },
        },
      ],
    },
  };
}

function slideCta({ badge, titulo, subtitulo, botao }) {
  return {
    type: "div",
    props: {
      style: {
        display: "flex",
        position: "relative",
        width: WIDTH,
        height: HEIGHT,
        background: `linear-gradient(160deg, ${CORES.ctaGradInicio} 0%, ${CORES.ctaGradFim} 100%)`,
      },
      children: [
        {
          type: "div",
          props: {
            style: {
              display: "flex",
              position: "absolute",
              top: 0,
              bottom: 0,
              left: 0,
              width: 14,
              background: "linear-gradient(#c9dcc4, #8fa98a 50%, #6f8a6a)",
            },
          },
        },
        {
          type: "div",
          props: {
            style: {
              display: "flex",
              flexDirection: "column",
              position: "absolute",
              left: 90,
              right: 90,
              top: HEIGHT * 0.32,
            },
            children: [
              pillBadge(badge, {
                bg: "rgba(143,169,138,0.18)",
                color: "#c9dcc4",
              }),
              {
                type: "div",
                props: {
                  style: {
                    display: "flex",
                    marginTop: 44,
                    color: "#FFFFFF",
                    fontFamily: "Playfair",
                    fontWeight: 700,
                    fontSize: 60,
                    lineHeight: 1.2,
                  },
                  children: titulo,
                },
              },
              {
                type: "div",
                props: {
                  style: {
                    display: "flex",
                    marginTop: 32,
                    color: "#d1d5db",
                    fontFamily: "Inter",
                    fontWeight: 400,
                    fontSize: 34,
                    lineHeight: 1.5,
                  },
                  children: subtitulo,
                },
              },
              {
                type: "div",
                props: {
                  style: {
                    display: "flex",
                    marginTop: 56,
                    alignSelf: "flex-start",
                    backgroundColor: CORES.salvia,
                    color: "#1f2419",
                    fontFamily: "Inter",
                    fontWeight: 700,
                    fontSize: 32,
                    padding: "22px 44px",
                    borderRadius: 999,
                  },
                  children: `${botao} >`,
                },
              },
              {
                type: "div",
                props: {
                  style: {
                    display: "flex",
                    marginTop: 32,
                    color: "#8fa98a",
                    fontFamily: "Inter",
                    fontWeight: 600,
                    fontSize: 30,
                  },
                  children: "Link na bio",
                },
              },
            ],
          },
        },
      ],
    },
  };
}

async function renderizarSlide(elemento) {
  const svg = await satori(elemento, { width: WIDTH, height: HEIGHT, fonts: FONTS });
  const resvg = new Resvg(svg, { fitTo: { mode: "width", value: WIDTH } });
  const png = resvg.render().asPng();
  // JPEG fica muito mais leve que PNG para slides com foto, e o Instagram
  // aceita JPEG normalmente — importante para não inflar o repositório.
  return sharp(png).flatten({ background: CORES.bege }).jpeg({ quality: 86 }).toBuffer();
}

// Tom do CTA por categoria — mesma lógica do banner do site (lib/articles.ts)
const CTA_POR_CATEGORIA = {
  "Marmita Congelada": {
    titulo: "Cansado de perder tempo decidindo o que comer todo dia?",
    subtitulo: "O Fit Lucrativo te mostra como ganhar esse tempo de volta.",
    botao: "Quero ganhar tempo",
  },
  "Marmita Fit": {
    titulo: "Quer uma vida mais leve, sem virar refém da cozinha?",
    subtitulo: "Veja como o Fit Lucrativo simplifica sua rotina fit de vez.",
    botao: "Quero uma rotina mais leve",
  },
  "Marmitas em Campinas": {
    titulo: "Quer ganhar tempo de volta com as marmitas da sua semana?",
    subtitulo: "O Fit Lucrativo mostra o caminho mais simples pra isso.",
    botao: "Quero ganhar tempo",
  },
  "Renda Extra com Marmitas": {
    titulo: "Cansado de bater o mês no zero a zero?",
    subtitulo: "Comece a lucrar vendendo marmita fit com o Fit Lucrativo.",
    botao: "Quero lucrar com marmita fit",
  },
};

async function gerarCarrosselDoArtigo(slug) {
  const filePath = path.join(ARTICLES_DIR, `${slug}.mdx`);
  if (!fs.existsSync(filePath)) {
    console.log(`FALHA ${slug} — arquivo não encontrado`);
    return false;
  }

  const raw = fs.readFileSync(filePath, "utf8");
  const { data, content } = matter(raw);
  const secoes = obterSecoesCarrossel(slug, content).slice(0, MAX_CONTENT_SLIDES);
  const cta = CTA_POR_CATEGORIA[data.categoria] || CTA_POR_CATEGORIA["Marmita Congelada"];
  const categoriaExibida = CATEGORIA_CARROSSEL[data.categoria] || data.categoria;
  const tituloCapa = data.titulo_carrossel || data.titulo;

  const outDir = path.join(OUTPUT_DIR, slug);
  fs.mkdirSync(outDir, { recursive: true });
  // Limpa slides antigos antes de gerar: se o novo lote tiver menos slides
  // que o anterior, um slide-N.jpg desatualizado (e possivelmente com
  // cidade/bairro de uma versão anterior do script) ficaria órfão na pasta.
  for (const arquivo of fs.readdirSync(outDir)) {
    if (/^slide-\d+\.jpg$/.test(arquivo)) fs.unlinkSync(path.join(outDir, arquivo));
  }

  const imagemBase64 = await baixarImagemBase64(data.imagem_capa);

  const slides = [];
  slides.push(slideCapa({ imagemBase64, categoria: categoriaExibida, titulo: tituloCapa }));
  secoes.forEach((s, i) => {
    slides.push(
      slideConteudo({
        categoria: categoriaExibida,
        secaoTitulo: s.titulo,
        secaoCorpo: s.corpo,
        pagina: i + 2,
        totalPaginas: secoes.length + 2,
      })
    );
  });
  slides.push(
    slideCta({
      badge: data.cta_badge || "Fit Lucrativo",
      titulo: data.cta_titulo || cta.titulo,
      subtitulo: data.cta_subtitulo || cta.subtitulo,
      botao: data.cta_botao || cta.botao,
    })
  );

  for (let i = 0; i < slides.length; i++) {
    const jpg = await renderizarSlide(slides[i]);
    fs.writeFileSync(path.join(outDir, `slide-${i + 1}.jpg`), jpg);
  }

  console.log(`OK ${slug} — ${slides.length} slides em public/carrossel/${slug}/`);
  return true;
}

const args = process.argv.slice(2);

if (args[0] === "--all") {
  const slugs = fs
    .readdirSync(ARTICLES_DIR)
    .filter((f) => f.endsWith(".mdx"))
    .map((f) => f.replace(/\.mdx$/, ""));
  const resultados = [];
  for (const slug of slugs) {
    resultados.push(await gerarCarrosselDoArtigo(slug));
  }
  const ok = resultados.filter(Boolean).length;
  console.log(`\n${ok}/${slugs.length} carrosséis gerados.`);
} else if (args[0]) {
  try {
    await gerarCarrosselDoArtigo(args[0]);
  } catch (err) {
    console.error("ERRO:", err.message);
    process.exit(1);
  }
} else {
  console.log("Uso: node scripts/gerar-carrossel.mjs <slug>  ou  --all");
  process.exit(1);
}
