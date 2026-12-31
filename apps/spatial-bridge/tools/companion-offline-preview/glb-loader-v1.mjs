import { validatePreviewGlb } from './model-admission.mjs';

/**
 * Minimal glTF Binary (.glb) Loader - Pure JS, No Dependencies
 * Parses glTF 2.0 binary format and extracts mesh geometry + animations.
 */

// glTF Chunk Types
const CHUNK_TYPES = { JSON: 0x4E4F534A, BINI: 0x004E4942 };

export async function loadGLB(name, loadBytes) {
  const arrayBuffer = await loadBytes(name);


  return parseGLB(arrayBuffer);
}

export function parseGLB(arrayBuffer) {
  validatePreviewGlb(arrayBuffer);
  const bytes = new Uint8Array(arrayBuffer);

  // Check magic number (glTF: g=0x67, l=0x6C, T=0x54, F=0x46)
  if (bytes[0] !== 0x67 || bytes[1] !== 0x6C || bytes[2] !== 0x54 || bytes[3] !== 0x46) {
    throw new Error('Invalid GLB magic number');
  }

  const version = readUint32(bytes, 4);
  if (version !== 2) throw new Error(`Unsupported GLB version: ${version}`);

  const length = readUint32(bytes, 8);
  if (length !== bytes.length) {
    console.warn(`[GLB] Length mismatch: header ${length} vs actual ${bytes.length}`);
  }

  let offset = 12;
  let jsonChunk = null, binChunk = null;

  while (offset < length) {
    const chunkLength = readUint32(bytes, offset);
    const chunkType = readUint32(bytes, offset + 4);
    const chunkData = bytes.slice(offset + 8, offset + 8 + chunkLength);

    if (chunkType === CHUNK_TYPES.JSON) {
      jsonChunk = JSON.parse(new TextDecoder().decode(chunkData));
    } else if (chunkType === CHUNK_TYPES.BINI) {
      binChunk = chunkData;
    }

    offset += 8 + chunkLength;
  }

  if (!jsonChunk) throw new Error('Missing JSON chunk');

  return processGLTF(jsonChunk, binChunk);
}

function readUint32(bytes, offset) {
  return new DataView(bytes.buffer, bytes.byteOffset + offset, 4).getUint32(0, true);
}

export function processGLTF(json, binBuffer) {
  const result = {
    scenes: json.scenes || [],
    nodes: json.nodes || [],
    meshes: json.meshes || [],
    materials: json.materials || [],
    bufferViews: json.bufferViews || [],
    animations: json.animations || []
  };

  // Parse accessors if binary data exists
  if (json.accessors && binBuffer) {
    result.accessorData = {};

    for (let i = 0; i < json.accessors.length; i++) {
      const acc = json.accessors[i];
      const bvIndex = acc.bufferView;

      if (bvIndex === undefined || !result.bufferViews[bvIndex]) continue;

      const bv = result.bufferViews[bvIndex];
      const byteOffset = (bv.byteOffset || 0) + (acc.byteOffset || 0);

      // Map component type number to typed array constructor
      const compType = acc.componentType;
      let Ctor, elemSize;

      switch (compType) {
        case 5120: Ctor = Int8Array; elemSize = 1; break;   // BYTE
        case 5121: Ctor = Int16Array; elemSize = 2; break; // SHORT
        case 5122: Ctor = Uint8Array; elemSize = 1; break; // UNSIGNED_BYTE
        case 5123: Ctor = Uint16Array; elemSize = 2; break; // UNSIGNED_SHORT
        case 5126: Ctor = Float32Array; elemSize = 4; break; // FLOAT
        default: continue;
      }

      // Get element count per component based on type (SCALAR, VECTOR2, etc)
      let vecSize;
      switch (acc.type) {
        case 'SCALAR': vecSize = 1; break;
        case 'VEC2': vecSize = 2; break;
        case 'VEC3': vecSize = 3; break;
        case 'VEC4': vecSize = 4; break;
        default: vecSize = 3; // Default to VEC3 for positions/normals
      }

      const dataLength = acc.count * vecSize;
      const dataArray = new Ctor(binBuffer.buffer, binBuffer.byteOffset + byteOffset, dataLength);

      result.accessorData[i] = { data: dataArray, count: acc.count, type: acc.type };
    }
  } else if (json.accessors) {
    // No binary data - accessors will be undefined in accessorData
    result.accessorData = {};
  }

  return result;
}

export function getSceneRootNodes(glTF) {
  if (!glTF.scenes || !glTF.scenes[0]) return [];
  const scene = glTF.scenes[0];
  return (scene.nodes || []).map(idx => ({ index: idx, name: glTF.nodes[idx]?.name || `Node_${idx}` }));
}

export function extractMeshGeometry(glTF, meshIndex) {
  if (!glTF.meshes?.[meshIndex]) return null;

  const primitives = glTF.meshes[meshIndex].primitives || [];
  const geometries = [];

  for (const prim of primitives) {
    const posAcc = prim.attributes?.POSITION !== undefined ? glTF.accessorData?.[prim.attributes.POSITION] : null;
    const normAcc = prim.attributes?.NORMAL !== undefined ? glTF.accessorData?.[prim.attributes.NORMAL] : null;
    const uvAcc = prim.attributes?.TEXCOORD_0 !== undefined ? glTF.accessorData?.[prim.attributes.TEXCOORD_0] : null;

    if (!posAcc) continue;
    const indices = prim.indices===undefined ? null : glTF.accessorData?.[prim.indices]?.data;
    if(prim.indices!==undefined && (!(indices instanceof Uint16Array) || indices.length%3 || indices.some(i=>i>=posAcc.count)))throw Error("Invalid authored triangle indices");

    geometries.push({
      positions: posAcc.data,
      normals: normAcc?.data || null,
      texCoords: uvAcc?.data || null,
      indices,
      vertexCount: posAcc.count
    });
  }

  return geometries.length > 0 ? geometries : null;
}

export function getNodeTransform(nodeIndex, glTF) {
  const node = glTF.nodes?.[nodeIndex];
  if (!node) return { translation: [0,0,0], rotation: [0,0,0,1], scale: [1,1,1] };

  return {
    translation: node.translation || [0,0,0],
    rotation: node.rotation || [0,0,0,1], // x,y,z,w order
    scale: node.scale || [1,1,1]
  };
}

export default { loadGLB, parseGLB, processGLTF, extractMeshGeometry, getNodeTransform, getSceneRootNodes };
