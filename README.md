# Hearth Banner Keep

![Concept art: Two rival settlements raise towers and rally warriors across a river as a ritual circle lights the dawn.](docs/concept-art.svg)

Prehistoric real-time strategy: grow a tribe, build a village, research magic and outlast rival tribes.

> Inspired by an older game. It is not affiliated with or endorsed by that game's creators or rights holders.

**Play it:** https://hearth-banner-keep.vercel.app


![hearth-banner-keep Architecture](docs/architecture.svg)

## Features

- Three tribes with their own units, buildings and gods
- Village economy: gather food, wood and stone, and grow the population
- Rituals and spells for three gods
- Campaign missions, a demo mission and a free battle mode

## Run it locally

```sh
cd game
npm install
npm run dev
```

`npm test` runs the tests and `npm run build` makes the production build.

## Project structure

```
data/   game data as JSON
game/   TypeScript and Vite source, with tests
docs/   build plan and concept art
wiki/   design notes
```

## Credits

- Code, art and text in this repository: the project author, with AI assistance.
- Unit, building, ritual and mission data derive from the data files of a 1999 strategy game. That data is not covered by this repository's MIT licence.

## License

MIT, see [LICENSE](LICENSE). It covers this project's own code, art and text.
