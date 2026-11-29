import analyzeProgress from "./tools/analyze-progress";
import { defineMcp } from "@lovable.dev/mcp-js";
import getProfileInfo from "./tools/get-profile";
import calculateMacros from "./tools/calculate-macros";
import estimateOneRepMax from "./tools/one-rep-max";

export default defineMcp({
  name: "healthy-life-tracker-mcp",
  title: "Projeto Garou 2.0",
  version: "0.1.0",
  instructions:
    "Ferramentas do Projeto Garou 2.0: calcule metas calóricas e macros (motor compartilhado Garou 2.0, com parâmetros configuráveis), estime 1RM (Epley) e consulte instruções de perfil. Os dados do usuário ficam no dispositivo — este servidor expõe apenas cálculos.",
  tools: [getProfileInfo, calculateMacros, estimateOneRepMax, analyzeProgress],
});
