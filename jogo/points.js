/* Pontos de descoberta do passeio (coordenadas do Revit em pés: x, y; f = pavimento) */
import { P, FLOOR_Y } from "./physics.js";

const IMG = (n) => `../assets/img/${n}.webp`;
export const POINTS = [
  { t: "Bem-vinda ao GALHA", k: "Praça Afonso Pena", f: 0, x: 8, y: 30, img: IMG("ext-perspectiva"), p: "Você chega pela Praça Afonso Pena. O GALHA reúne coworking, produção audiovisual e cultura num só lugar, e o térreo se abre para quem passa: dá para atravessar o lote até o Banhado." },
  { t: "Fachada leste", k: "Ripado e pedra moledo", f: 0, x: 14, y: 62, img: IMG("ext-fachada-leste"), p: "Brises verticais em metalon marrom, inclinados a 30°, desenham a curva da fachada. A parede em pedra moledo contrasta com o ripado, e a abertura curva revela o vão livre." },
  { t: "Vão livre", k: "Permeabilidade urbana", f: 0, x: -28, y: 38, img: IMG("hero"), p: "Um vão de 22,13 × 11,45 m atravessa o edifício. Inspirado no MASP, ele deixa o olhar e as pessoas passarem da praça até o Banhado, estendendo o espaço público para dentro do lote." },
  { t: "Recepção", k: "Acolhimento", f: 0, x: -22, y: 18, img: IMG("int-recepcao"), p: "O balcão de madeira e as catracas organizam a chegada. Daqui, a escada e o elevador panorâmico levam ao coworking, aos estúdios e ao rooftop." },
  { t: "Cafeteria", k: "Encontro e permanência", f: 0, x: -20, y: 57, img: IMG("int-cafeteria"), p: "A cafeteria se abre para um deck curvo sob o vão livre: um lugar para encontros rápidos, reuniões informais e para quem só está de passagem." },
  { t: "Brises móveis", k: "Varanda oeste · 1º pavimento", f: 1, x: -62, y: 36, img: IMG("det-brise-movel"), p: "Na varanda dos andares superiores, painéis de madeira giram sobre o próprio eixo e controlam o sol forte da tarde sem fechar a vista para o Banhado." },
  { t: "Cinema ao ar livre", k: "Cultura na praça", f: 0, x: -94, y: 40, img: IMG("ext-cinema"), p: "Assentos no gramado e uma tela para sessões ao ar livre: a produção audiovisual do edifício encontra o público da cidade." },
  { t: "Pergolado do jardim", k: "Convivência", f: 0, x: -93, y: 28, img: IMG("ext-aerea"), p: "Um pergolado com mesas e vegetação marca o centro do jardim: sombra para ficar, conversar e trabalhar ao ar livre." },
  { t: "Feira e barracas", k: "A praça continua aqui", f: 0, x: -100, y: 3, img: IMG("ext-isometrica"), p: "Barracas de feira e bancos com floreiras trazem para o lote a vida da Praça Afonso Pena: um espaço público de verdade." },
  { t: "Escada externa retrátil", k: "Circulação de emergência", f: 0, x: -24, y: -17, img: IMG("det-escada"), p: "A escada de emergência do rooftop corre pela fachada. O último lance é retrátil: fica recolhido e só desce quando é preciso." },
  { t: "Elevador panorâmico", k: "Trocar de andar", f: 0, x: -62, y: 4, img: IMG("ext-fachada-oeste"), p: "Elevador de vidro na fachada norte, voltado para o Banhado. Use o painel do elevador (ou a tecla E perto dele) para ir direto a qualquer andar, inclusive o rooftop. A escada interna fica logo atrás da recepção." },
  { t: "Coworking", k: "1º pavimento", f: 1, x: -38, y: 32, img: IMG("int-coworking"), p: "Mesas compartilhadas no centro do andar, com jardineiras e luz natural. É aqui que estudantes, profissionais e criadores trabalham lado a lado." },
  { t: "Cabines acústicas", k: "Foco e privacidade", f: 1, x: -48, y: 44, img: "../assets/img/jogo-cabines.jpg", p: "Quatro cabines privativas com tratamento acústico para chamadas, videoconferências e concentração, sem atrapalhar o espaço coletivo." },
  { t: "Sala de reunião", k: "1º pavimento", f: 1, x: -4, y: 62, img: IMG("int-reuniao"), p: "Salas modulares e de reunião completam o coworking, junto com a administração, o marketing, o financeiro e a diretoria." },
  { t: "Estúdios", k: "2º pavimento · produção audiovisual", f: 2, x: -30, y: 43, img: IMG("int-video"), p: "Estúdios de vídeo, fotografia e rápidos, com fundo verde e iluminação profissional. As paredes têm gesso duplo, lã de rocha e câmara de ar para o isolamento acústico." },
  { t: "Som e podcast", k: "2º pavimento", f: 2, x: -6, y: 44, img: IMG("int-podcast"), p: "Estúdio de som, sala de podcast e salas de edição: da captação à pós-produção no mesmo andar." },
  { t: "Pergolado do rooftop", k: "Cobertura · 600 m²", f: 3, x: -34, y: 30, img: IMG("roof-pergolado"), p: "O pergolado paramétrico abriga o estar central do rooftop, cercado por jardins em laje verde." },
  { t: "Deck de yoga", k: "Bem-estar", f: 3, x: -36, y: 14, img: IMG("roof-yoga"), p: "Um deck drenante em madeira WPC para yoga, alongamento e descanso ao ar livre, com o céu aberto acima." },
  { t: "Jardins e laje verde", k: "Natureza sobre a estrutura", f: 3, x: -12, y: 44, img: IMG("roof-jardim"), p: "Substrato, manta geotêxtil e camadas drenantes permitem jardins de verdade no alto do edifício." },
  { t: "Mirante do Banhado", k: "O fim do passeio", f: 3, x: -60, y: 36, img: IMG("roof-deck"), p: "Olhe para o oeste. A valorização das visuais para o Banhado orientou todo o projeto, e é daqui que ela se revela por inteiro.", final: true },
];

const at = (x, y, f) => { const v = P(x, y, 0); v.y = FLOOR_Y[f]; return v; };
export const SPAWN = { pos: at(19, 30, 0), yaw: -Math.PI / 2 }; // de frente para a fachada leste
export const LIFT_SPOTS = [at(-62, 4, 0), at(-62, 4, 1), at(-62, 4, 2), at(-62, 4, 3)]; // diante da cabine de vidro (x≈-19 m)
export const LIFT_DOOR = at(-62, 4, 0); // ponto 11: elevador panorâmico
export const STAIR_FOOT = new (LIFT_DOOR.constructor)(-3.0, 0, 0.8); // pé da escada interna (metros)
