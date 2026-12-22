import { GoogleGenAI, type Content } from '@google/genai';
import type { CloudAgentHub, EnrichedMcpTool } from './cloudAgentHub.js';
import { getCurrentGeminiApiKey, getCurrentGeminiModel, getCurrentPairCode } from './requestContext.js';
import { mcpToolToGeminiDeclaration } from './schemaSanitizer.js';

export interface ChatTurnRequest {
  message: string;
  history?: Array<{ role: 'user' | 'assistant'; text: string }>;
  activeDwgTitle?: string;
  selectedToolsets?: string[];
}

export interface ChatTurnResponse {
  reply: string;
  toolCallsExecuted: Array<{ toolName: string; args: Record<string, unknown>; isError: boolean; durationMs: number }>;
  modelUsed: string;
}

const DEFAULT_MODEL = 'gemini-2.5-flash';

function resolveGeminiConfig(): { apiKey: string; model: string } {
  const apiKey = getCurrentGeminiApiKey() || (process.env.GEMINI_API_KEY || '').trim();
  const model = getCurrentGeminiModel() || (process.env.GEMINI_MODEL || DEFAULT_MODEL).trim();
  if (!apiKey) {
    throw new Error('Configura tu API Key de Gemini (BYOK) en la barra superior antes de usar el chat.');
  }
  return { apiKey, model };
}

export async function runCivil3DGeminiChat(
  hub: CloudAgentHub,
  req: ChatTurnRequest
): Promise<ChatTurnResponse> {
  const { apiKey, model } = resolveGeminiConfig();
  const pairCode = getCurrentPairCode();
  const session = hub.getActiveSession(pairCode);

  const ai = new GoogleGenAI({ apiKey });

  const availableTools: EnrichedMcpTool[] = session
    ? req.selectedToolsets && req.selectedToolsets.length > 0
      ? session.tools.filter((t) => req.selectedToolsets!.includes(t.toolset))
      : session.tools
    : [];

  // Map sanitized Gemini function names back to real MCP tool names
  const nameMap = new Map<string, string>();
  const declarations = availableTools.slice(0, 80).map((t) => {
    const decl = mcpToolToGeminiDeclaration(t);
    nameMap.set(decl.name!, t.name);
    return decl;
  });

  const sysInstruction = [
    'Eres el asistente experto de **Civil 3D MCP Studio (CITEC PLUS)** para ingeniería civil en Autodesk Civil 3D (2024–2027, Español e Inglés).',
    'Responde siempre en español claro y técnico, con tablas Markdown cuando muestres listas, progresivas, volúmenes o resúmenes (para que el usuario pueda exportarlas a Excel).',
    'REGLAS DE IDIOMA ES/EN: Nunca asumas nombres de estilos en inglés o español (ej. "Standard" vs "Estándar" o formatos de puntos). Consulta primero el catálogo/estado real del dibujo con las herramientas disponibles.',
    'SEGURIDAD: Antes de ejecutar acciones destructivas (borrar objetos o sobrescribir diseños), confirma explícitamente con el usuario.',
    session
      ? `Sesión vinculada: ${session.pairCode} | Dibujo activo: ${req.activeDwgTitle || session.localInstances[0]?.dwgTitle || 'desconocido'} | Herramientas disponibles: ${availableTools.length}.`
      : 'Actualmente NO hay un Conector Civil 3D vinculado. Responde con guía técnica y recuerda al usuario vincular su conector local para leer/editar el .dwg en vivo.',
  ].join('\n');

  const contents: Content[] = [];
  for (const h of (req.history || []).slice(-12)) {
    contents.push({
      role: h.role === 'assistant' ? 'model' : 'user',
      parts: [{ text: h.text }],
    });
  }
  contents.push({ role: 'user', parts: [{ text: req.message }] });

  const toolCallsExecuted: ChatTurnResponse['toolCallsExecuted'] = [];

  for (let round = 0; round < 6; round++) {
    const response = await ai.models.generateContent({
      model,
      contents,
      config: {
        systemInstruction: sysInstruction,
        ...(declarations.length > 0 ? { tools: [{ functionDeclarations: declarations }] } : {}),
        temperature: 0.2,
      },
    });

    const candidate = response.candidates?.[0];
    const parts = candidate?.content?.parts || [];
    const fnCalls = parts.filter((p) => p.functionCall);

    if (fnCalls.length === 0 || !session) {
      const textReply = parts
        .map((p) => p.text || '')
        .join('')
        .trim();
      return {
        reply: textReply || 'Sin respuesta de Gemini.',
        toolCallsExecuted,
        modelUsed: model,
      };
    }

    contents.push({ role: 'model', parts });
    const responseParts: any[] = [];

    for (const part of fnCalls) {
      const fc = part.functionCall!;
      const realToolName = nameMap.get(fc.name || '') || fc.name || '';
      const args = (fc.args && typeof fc.args === 'object' ? fc.args : {}) as Record<string, unknown>;
      try {
        const res = await hub.callTool(pairCode, realToolName, args, 'gemini');
        toolCallsExecuted.push({ toolName: realToolName, args, isError: res.isError, durationMs: res.durationMs });
        responseParts.push({
          functionResponse: {
            name: fc.name,
            response: { result: res.json ?? res.text.slice(0, 12_000) },
          },
        });
      } catch (err: any) {
        toolCallsExecuted.push({ toolName: realToolName, args, isError: true, durationMs: 0 });
        responseParts.push({
          functionResponse: {
            name: fc.name,
            response: { error: err?.message || 'Error ejecutando herramienta en Civil 3D.' },
          },
        });
      }
    }

    contents.push({ role: 'user', parts: responseParts });
  }

  return {
    reply: 'Se alcanzó el límite de iteraciones de herramientas en este turno. Revisa los resultados ejecutados arriba y dime cómo continuar.',
    toolCallsExecuted,
    modelUsed: model,
  };
}
