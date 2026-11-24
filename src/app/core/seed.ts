import { derive } from './credentials';
import { ForumState } from './models';

export async function createSeed(): Promise<ForumState> {
  const date = (days: number) => new Date(Date.now() - days * 86400000).toISOString();
  return {
    version: 1,
    users: [
      {
        id: 1,
        name: 'Elena Ríos',
        email: 'admin@nexo.test',
        role: 'ADMINISTRADOR',
        active: true,
        credential: await derive('Arcilla2026!'),
      },
      {
        id: 2,
        name: 'Tomás Silva',
        email: 'usuario@nexo.test',
        role: 'USUARIO',
        active: true,
        credential: await derive('Comunidad2026!'),
      },
      {
        id: 3,
        name: 'Camila Soto',
        email: 'camila@nexo.test',
        role: 'USUARIO',
        active: true,
        credential: await derive('Lecturas2026!'),
      },
    ],
    categories: [
      {
        id: 1,
        name: 'Tecnología',
        icon: '⌘',
        description: 'Herramientas, ideas y el mundo que viene.',
      },
      { id: 2, name: 'Educación', icon: '✎', description: 'Aprender algo nuevo, juntos.' },
      { id: 3, name: 'Videojuegos', icon: '◈', description: 'Historias que también se juegan.' },
      { id: 4, name: 'Cultura', icon: '❋', description: 'Libros, arte y otras formas de mirar.' },
      { id: 5, name: 'Comunidad', icon: '☷', description: 'Un lugar para encontrarnos.' },
    ],
    topics: [
      {
        id: 1,
        title: '¿Qué herramienta les cambió la forma de trabajar?',
        content:
          'A veces una herramienta pequeña hace una gran diferencia. En mi caso, empezar a llevar un cuaderno de ideas me ayudó a ordenar los proyectos antes de abrir el computador.\n\n¿Qué descubrieron ustedes? Puede ser una aplicación, un método o una costumbre. Me encantaría conocer sus experiencias.',
        categoryId: 1,
        authorId: 2,
        createdAt: date(1),
      },
      {
        id: 2,
        title: 'Aprender sin apuro: sus mejores recomendaciones',
        content:
          'Estoy intentando aprender algo nuevo cada semana, sin convertirlo en otra obligación.\n\n¿Tienen algún curso, podcast o libro que les haya despertado curiosidad? Compartamos recursos y maneras de estudiar que realmente disfrutemos.',
        categoryId: 2,
        authorId: 3,
        createdAt: date(2),
      },
      {
        id: 3,
        title: 'Juegos para una tarde tranquila',
        content:
          'Busco juegos con buena música, un mundo interesante y espacio para explorar a mi ritmo. Esas experiencias que se sienten como una pausa.\n\n¿Cuáles recomendarían y qué los hace especiales para ustedes?',
        categoryId: 3,
        authorId: 2,
        createdAt: date(3),
      },
      {
        id: 4,
        title: 'Un libro que se quedó con ustedes',
        content:
          'Hay libros que terminamos de leer y seguimos pensando durante semanas. No tienen que ser los más conocidos: a veces llegan justo cuando los necesitamos.\n\n¿Qué lectura les pasó eso y por qué?',
        categoryId: 4,
        authorId: 3,
        createdAt: date(4),
      },
      {
        id: 5,
        title: 'Bienvenidos a Nexo: este espacio también es suyo',
        content:
          'Creemos que una buena conversación empieza con curiosidad y respeto. Este foro es un espacio para compartir lo que sabemos, preguntar sin miedo y encontrar otras perspectivas.\n\nPreséntense, cuenten qué les interesa y ayúdennos a construir una comunidad donde todos podamos participar. Evitemos insultos, datos personales de terceros y publicaciones que no aportan a la conversación.',
        categoryId: 5,
        authorId: 1,
        createdAt: date(5),
      },
      {
        id: 6,
        title: 'Crear cosas con las manos, descansar de las pantallas',
        content:
          'Este fin de semana probé un taller de cerámica. Fue bonito dedicar un rato a algo tangible, aceptar que no todo tiene que quedar perfecto y aprender desde cero.\n\n¿Qué actividades les ayudan a desconectarse?',
        categoryId: 4,
        authorId: 2,
        createdAt: date(6),
      },
    ],
    comments: [
      {
        id: 1,
        topicId: 1,
        authorId: 3,
        content:
          'Para mí fue organizar las tareas en pasos pequeños. Parece simple, pero cambió todo.',
        createdAt: date(0.8),
      },
      {
        id: 2,
        topicId: 1,
        authorId: 1,
        content:
          'Me gusta la idea del cuaderno. Dejar una pregunta escrita antes de terminar el día también ayuda.',
        createdAt: date(0.5),
      },
      {
        id: 3,
        topicId: 2,
        authorId: 2,
        content: 'Recomiendo elegir un proyecto pequeño y aprender lo necesario para hacerlo.',
        createdAt: date(1.5),
      },
      {
        id: 4,
        topicId: 5,
        authorId: 3,
        content: '¡Qué gusto encontrar un espacio así! Me interesan los libros y el diseño.',
        createdAt: date(4),
      },
    ],
    decisions: [],
  };
}
