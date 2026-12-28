/**
 * Holodeck 3D Companions - Real GLB Model Loading & Animation (FIXED)
 *
 * Loads and renders actual .glb models (pylon.glb, stacky-gold.glb) with animation support.
 * Compatible with holodeck-room-v1.mjs vanilla WebGL renderer.
 *
 * Fixes applied:
 * 1. drawGeometry now uploads/binds transformed geometry before drawing
 * 2. applyAnimationSamples reads actual sampler input/output for articulated poses
 * 3. dispose() properly cleans per-companion WebGL buffers
 *
 * Assets:
 * - assets/companions/pylon.glb (1,335,980 bytes) - Articulated robot companion
 * - assets/companions/stacky-gold.glb (1,286,148 bytes) - Decorative object
 */

import { createLobsterRoomGeometry } from './lobster-room-geometry.mjs';
import { loadGLB, extractMeshGeometry, getNodeTransform, getSceneRootNodes } from './glb-loader-v1.mjs';

// Companion configuration
const COMPANIONS_CONFIG = Object.freeze({
  pylon: {
    url: 'pylon.optimized.glb',
    anchor: [1.38, 0.75, -2.2], // Near console right corner
    scale: 1.0,
    hasAnimation: true,
    animationName: 'Bridge_Watch'
  },
  stackyGold: {
    url: 'stacky-gold.glb',
    anchor: [-1.38, 0.75, -2.2], // Near console left corner
    scale: 0.8,
    hasAnimation: true, // Both GLBs have Bridge_Watch animation
    animationName: 'Bridge_Watch'
  }
});

/**
 * Create 3D companions scene with GLB loading and rendering
 */
const REAR_WALL_FLOOR_ANCHORS = Object.freeze({
  pylon: Object.freeze([2.70, 0, 2.35]),
  stackyGold: Object.freeze([-2.85, 0.822, 1.55])
});

export function createHolodeck3DCompanionsScene({ gl, loadBytes, floorPlacement = null, includeOpenClawLobster = false, lobsterReducedMotion = false } = {}) {
  const rearWallFloor = floorPlacement === 'rear-wall-floor';
  const companions = {};
  const lobsterBuffers=new Map();
  let lobster=null,lobsterLoad=null,lobsterRender=null,lobsterFrameId=0;
  let disposed = false;

  // Track WebGL resources per mesh for proper cleanup

  /**
   * Load a single companion GLB model
   */
  async function loadCompanion(name) {
    if (disposed) return null;

    const config = COMPANIONS_CONFIG[name];
    if (!config) {
      console.warn(`[3D Companions] Unknown companion: ${name}`);
      return null;
    }

    try {
      // Load GLB file
      const glbData = await loadGLB(config.url, loadBytes);
      if (disposed) return null;

      // Extract root nodes from first scene
      const rootNodeIndices = getSceneRootNodes(glbData);
      const requested=glbData.animations?.find(clip=>clip.name===config.animationName);
      const animationSampling=compileAnimation(requested,glbData);
      const animation=animationSampling?requested:null;

      if (rootNodeIndices.length === 0) {
        console.warn(`[3D Companions] No root nodes in ${name}`);
        return null;
      }

      // Process all meshes referenced by root node
      const sceneMeshes = [];

      for (const rootNode of rootNodeIndices) {
        // Recursively collect mesh-to-node mappings: each mesh gets its closest animated ancestor
        const meshNodePairs = collectMeshNodePairs(rootNode.index, glbData.nodes, animation);

        const parents = new Map();
        glbData.nodes.forEach(({children=[]},parent)=>children.forEach(child=>parents.set(child,parent)));
        for (const { meshIndex, animatableNodeIndex, meshNodeIndex } of meshNodePairs) {
          const geometryList = extractMeshGeometry(glbData, meshIndex);

          if (geometryList) {
            // Get the node that will be animated (or root if no animation)
            const animatableNode = glbData.nodes[animatableNodeIndex];
            const nodeTransform = getNodeTransform(animatableNodeIndex, glbData);

            const ancestry=[];
            for(let node=meshNodeIndex;node!==undefined;node=parents.get(node)){
              if(ancestry.includes(node)||glbData.nodes[node].matrix)throw Error("Unsupported mesh hierarchy");
              ancestry.push(node);
            }
            sceneMeshes.push({
              meshNodeIndex, ancestry,
              name: `${name}_${animatableNode.name || 'unnamed'}_${meshIndex}`,
              meshIndex: meshIndex,
              animatedNodeIndex: animatableNodeIndex, // CRITICAL: numeric node index for animation binding
              geometryList: name==='pylon'||name==='stackyGold'
                ? geometryList.map((geometry,i)=>{
                  const primitive=glbData.meshes[meshIndex]?.primitives?.[i];
                  const baseColor=glbData.materials[primitive?.material]?.pbrMetallicRoughness?.baseColorFactor;
                  const authoredColor=Array.isArray(baseColor)&&baseColor.length===4&&baseColor.every(x=>Number.isFinite(x)&&x>=0&&x<=1)
                    ? baseColor.slice(0,3):undefined;
                  return {...geometry,authoredColor};
                }):geometryList,
              transform: nodeTransform,
              configAnchor: config.anchor,
              scale: config.scale
            });
          }
        }
      }

      // Store companion data with per-companion buffer tracking
      companions[name] = {
        loaded: true,
        name,
        glbData,
        meshes: sceneMeshes,
        animation,
        animationSampling,
        animationTime: 0,
        lastUpdate: performance.now(),
        buffers: new Map() // Per-companion WebGL buffer tracking for disposal
      };

      console.log(`[3D Companions] Loaded ${name}: ${sceneMeshes.length} meshes, ${glbData.animations?.length || 0} animations`);

      return companions[name];

    } catch (err) {
      console.error(`[3D Companions] Failed to load ${name}:`, err.message);
      return null;
    }
  }

  /**
   * Recursively collect mesh-to-node pairs: each mesh bound to its closest animated ancestor
   * This ensures proper animation binding - mesh inherits transform from nearest animated node
   *
   * @param {number} nodeIndex - Current node index in GLTF nodes array
   * @param {Array} nodes - GLTF nodes array
   * @param {object|null} animation - First animation (to check which nodes have channels)
   * @returns {Array} Array of { meshIndex, animatableNodeIndex } objects
   */
  function collectMeshNodePairs(nodeIndex, nodes, animation) {
    const pairs = [];
    const node = nodes[nodeIndex];

    if (!node) return pairs;

    // Determine if this node is animated (has animation channels)
    const isAnimatedNode = animation?.channels?.some(ch => ch.target?.node === nodeIndex);

    // Track the closest animated ancestor for this subtree
    // Start with current node if it's animated, or will be overridden by parent
    let currentAnimatedAncestor = isAnimatedNode ? nodeIndex : null;

    // If this node has a mesh, add it paired with the current animated ancestor
    if (node.mesh !== undefined) {
      // Use this node itself if animated, otherwise use ancestor or fallback to node itself
      const animatableIndex = currentAnimatedAncestor ?? nodeIndex;
      pairs.push({
        meshIndex: node.mesh,
        meshNodeIndex: nodeIndex,
        animatableNodeIndex: animatableIndex
      });
    }

    // Recurse into children, passing down the animated ancestor context
    if (node.children) {
      for (const childIndex of node.children) {
        const childIsAnimated = animation?.channels?.some(ch => ch.target?.node === childIndex);

        // Update animated ancestor for this child's subtree
        const childAnimatedAncestor = childIsAnimated ? childIndex : currentAnimatedAncestor;

        // Collect pairs from children with their animated ancestor context
        const childPairs = collectMeshNodePairsWithContext(childIndex, nodes, animation, childAnimatedAncestor);
        pairs.push(...childPairs);
      }
    }

    return pairs;
  }

  /**
   * Helper that collects mesh-node pairs with explicit animated ancestor context
   * This is cleaner than trying to track state through recursion
   *
   * @param {number} nodeIndex - Current node index
   * @param {Array} nodes - GLTF nodes array
   * @param {object|null} animation - First animation
   * @param {number|null} animatedAncestor - Closest animated ancestor node index (or null)
   * @returns {Array} Array of { meshIndex, animatableNodeIndex } objects
   */
  function collectMeshNodePairsWithContext(nodeIndex, nodes, animation, animatedAncestor) {
    const pairs = [];
    const node = nodes[nodeIndex];

    if (!node) return pairs;

    // Check if THIS node is animated
    const thisNodeIsAnimated = animation?.channels?.some(ch => ch.target?.node === nodeIndex);

    // Determine which animated node governs meshes in this subtree
    const governingAnimatedNode = thisNodeIsAnimated ? nodeIndex : animatedAncestor;

    // Add this node's mesh if it has one
    if (node.mesh !== undefined) {
      // Use the governing animated node, or fall back to this node itself if no animation
      const animatableIndex = governingAnimatedNode ?? nodeIndex;
      pairs.push({
        meshIndex: node.mesh,
        meshNodeIndex: nodeIndex,
        animatableNodeIndex: animatableIndex
      });
    }

    // Recurse into children with updated animated ancestor context
    if (node.children) {
      for (const childIndex of node.children) {
        const childGoverningAncestor = thisNodeIsAnimated ? nodeIndex : governingAnimatedNode;
        const childPairs = collectMeshNodePairsWithContext(childIndex, nodes, animation, childGoverningAncestor);
        pairs.push(...childPairs);
      }
    }

    return pairs;
  }

  /**
   * Load all companions
   */
  async function loadAllCompanions() {
    if (disposed) return [];

    if (includeOpenClawLobster===true) {
      lobsterLoad??=createLobsterRoomGeometry({loadBytes,reducedMotion:lobsterReducedMotion===true}).catch(()=>null);
      void lobsterLoad.then(ready=>{if(!disposed)lobster=ready;});
    }
    const results = await Promise.all(
      Object.keys(COMPANIONS_CONFIG).map(name => loadCompanion(name))
    );

    if (lobsterLoad) await lobsterLoad;
    return disposed ? [] : results.filter(r => r !== null);
  }

  /**
   * Update companion animations and return animation states
   */
  function updateCompanionAnimations(deltaTimeSeconds) {
    const states = [];

    for (const [name, companion] of Object.entries(companions)) {
      if (!companion.loaded || !companion.animation) continue;

      // Advance animation time
      companion.animationTime += deltaTimeSeconds;

      // Wrap around at a reasonable period (e.g., 10 seconds for looping)
      const period = companion.animationSampling.period;
      companion.animationTime %= period;

      states.push({
        name,
        time: companion.animationTime,
        animation: companion.animation.name || 'unnamed'
      });
    }

    return states;
  }


  /**
   * Resolve glTF numeric time/value accessor indexes once at load. Both original
   * Bridge_Watch models use strictly increasing float32 times and LINEAR tracks.
   */
  function compileAnimation(animation, glbData) {
    if (!Array.isArray(animation?.channels) || !animation.channels.length || !Array.isArray(animation.samplers)) return null;
    const tracks=[], seen=new Set();
    let period=0;
    for(const channel of animation.channels){
      const idx=channel.sampler, node=channel.target?.node, path=channel.target?.path;
      if(!Number.isInteger(idx)||!Number.isInteger(node)||!glbData.nodes[node]||!['translation','rotation','scale'].includes(path))return null;
      const sampler=animation.samplers[idx], width=path==='rotation'?4:3;
      const input=glbData.accessorData?.[sampler?.input],output=glbData.accessorData?.[sampler?.output];
      const times=input?.data, values=output?.data, key=node+':'+path;
      if(seen.has(key)||!Number.isInteger(sampler?.input)||!Number.isInteger(sampler?.output)||
         (sampler.interpolation??'LINEAR')!=='LINEAR'||input?.type!=='SCALAR'||output?.type!==(width===4?'VEC4':'VEC3')||
         !(times instanceof Float32Array)||!(values instanceof Float32Array)||times.length<2||times.length>4096||
         times[0]!==0||values.length!==times.length*width||
         times.some((t,i)=>!Number.isFinite(t)||(i>0&&t<=times[i-1]))||values.some(v=>!Number.isFinite(v)))return null;
      if(path==='rotation')for(let i=0;i<values.length;i+=4)if(Math.hypot(values[i],values[i+1],values[i+2],values[i+3])<1e-8)return null;
      seen.add(key);period=Math.max(period,times[times.length-1]);tracks.push({node,path,width,times,values});
    }
    return period>0?{period,tracks}:null;
  }
  function unitRotation(v){
    const n=Math.hypot(...v);return v.map(x=>x/n);
  }
  function interpolateTrack(track,t){
    const {times,values,width,path}=track,rotation=path==='rotation';
    if(t<=times[0]){const v=Array.from(values.subarray(0,width));return rotation?unitRotation(v):v;}
    if(t>=times[times.length-1]){const v=Array.from(values.subarray(values.length-width));return rotation?unitRotation(v):v;}
    let lo=0,hi=times.length-1;
    while(hi-lo>1){const m=(lo+hi)>>1;if(times[m]<=t)lo=m;else hi=m;}
    const f=(t-times[lo])/(times[hi]-times[lo]);
    let a=Array.from(values.subarray(lo*width,(lo+1)*width)),b=Array.from(values.subarray(hi*width,(hi+1)*width));
    if(!rotation)return a.map((v,i)=>v+(b[i]-v)*f);
    a=unitRotation(a);b=unitRotation(b);
    let dot=a.reduce((s,v,i)=>s+v*b[i],0);
    if(dot<0){b=b.map(x=>-x);dot=-dot;}
    if(dot>.9995)return unitRotation(a.map((v,i)=>v+(b[i]-v)*f));
    const q=Math.acos(Math.min(1,dot)),d=Math.sin(q);
    return unitRotation(a.map((v,i)=>(v*Math.sin((1-f)*q)+b[i]*Math.sin(f*q))/d));
  }
  function applyAnimationSamples(compiled,glbData,time,outTransforms=new Map()){
    if(!compiled||!Number.isFinite(time))return outTransforms;
    for(const track of compiled.tracks){
      const t=outTransforms.get(track.node)??getNodeTransform(track.node,glbData);
      t[track.path]=interpolateTrack(track,time);
      outTransforms.set(track.node,t);
    }
    return outTransforms;
  }


  /**
   * Draw companions using WebGL with animated transforms
   * Returns object with draw result and verification data for regression tests
   *
   * @param {Float32Array} projectionMatrix - Projection matrix from renderer
   * @param {Float32Array} viewMatrix - View matrix per eye
   * @param {number} time - Milliseconds since session start (for animation)
   * @param {number[]} consoleOffset - Console position offset for tracking
   * @param {object} attributeLocations - Shader attribute locations { posAttrib, colorAttrib, normalAttrib, emissionAttrib }
   * @returns {{ drewSomething: boolean, companionStates: Array }}
   */
  function draw(projectionMatrix, viewMatrix, time, consoleOffset = [0, 0, 0], attributeLocations = {}) {
    // Early return if disposed or no companions loaded yet (prevents WebGL errors)
    if (disposed) return { drewSomething: false, companionStates: [] };

    const uploads=createGeometryUploadTransaction(gl);
    let nextLobster=lobsterRender;
    let drewSomething = false;
    try {
    const companionStates = [];

    // Check if any companions are loaded; skip draw if none ready
    const loadedCompanions = Object.entries(companions).filter(([_, c]) => c?.loaded);
    if (loadedCompanions.length === 0 && !lobster) {
      return { drewSomething: false, companionStates: [] };
    }

    // Extract attribute locations with sensible defaults
    const posAttribLocation = attributeLocations?.posAttrib !== undefined ? attributeLocations.posAttrib : 0;
    const colorAttribLocation = attributeLocations?.colorAttrib !== undefined ? attributeLocations.colorAttrib : 1;
    const normalAttribLocation = attributeLocations?.normalAttrib !== undefined ? attributeLocations.normalAttrib : 2;
    const emissionAttribLocation = attributeLocations?.emissionAttrib !== undefined ? attributeLocations.emissionAttrib : 3;

    for (const [name, companion] of Object.entries(companions)) {
      if (!companion.loaded || !companion.meshes?.length) continue;
      let submitted=0;

      // Update animation time if this companion has animation
      if (companion.animation) {
        companion.animationTime = (Number.isFinite(time) ? time / 1000 : 0) % companion.animationSampling.period;
      }

      // Apply animation samples to get animated node transforms
      const animatedTransforms = new Map();
      if (companion.animation && companion.glbData) {
        applyAnimationSamples(
          companion.animationSampling,
          companion.glbData,
          companion.animationTime,
          animatedTransforms
        );
      }

      for (const mesh of companion.meshes) {
        const anchor = rearWallFloor ? REAR_WALL_FLOOR_ANCHORS[name] : add3(mesh.configAnchor, consoleOffset);
        const scale = mesh.scale;

        // Apply transformation to geometry and draw each primitive
        for (const [primitiveIndex, geometry] of mesh.geometryList.entries()) {
          if (!geometry.positions) continue;


          // Get animated transform for this MESH'S animated node index (numeric GLTF node index)
          // CRITICAL FIX: Use mesh.animatedNodeIndex (e.g., 9, 23, 33) not mesh.name
          const nodeTransform = mesh.ancestry.map(node=>animatedTransforms.get(node) ?? getNodeTransform(node,companion.glbData));

          // Create/upload transformed geometry buffer with real indexed data
          // For animated companions, we MUST recreate buffers every frame as positions change
          const bufferKey = `${name}_${mesh.meshNodeIndex}_${mesh.meshIndex}_${primitiveIndex}`;  // Use numeric indices for buffer key
          const hasAnimationChannel = !!companion.animation && mesh.ancestry.some(node=>animatedTransforms.has(node));

          let bufferObj = companion.buffers.get(bufferKey);

          // Force recreate if this mesh's node is currently animated (transform changed) or buffer missing
          const sampleKey = anchor.join(',') + ':' + (hasAnimationChannel ? companion.animationTime : 'static');
          const forceRecreate = !bufferObj || !bufferObj.vertexCount || bufferObj.sampleKey!==sampleKey;

          if (forceRecreate) {
            bufferObj = createAndUploadTransformedGeometry(uploads, geometry, anchor, scale, nodeTransform);
            bufferObj.sampleKey=sampleKey;
            uploads.replace(companion.buffers,bufferKey,bufferObj);
          }

          // Draw uploaded buffer with correct attribute setup
          if (drawUploadedGeometry(
            gl,
            bufferObj,
            posAttribLocation,
            colorAttribLocation,
            normalAttribLocation,
            emissionAttribLocation
          )) { submitted++; drewSomething=true; }
        }
      }

      // Track state for verification
      companionStates.push({
        name,
        submitted,
        animationTime: companion.animationTime,
        meshCount: companion.meshes.length,
        buffersUploaded: companion.buffers.size,
        hasAnimation: !!companion.animation
      });
    }

    if(lobster&&Number.isFinite(time)&&time>=0&&(!lobsterRender||time>=lobsterRender.time)){
      const anchor=rearWallFloor ? [3.65,-0.007,2.40] : add3([0,0.75,-2.95],consoleOffset),key=anchor.join(',');
      if(!lobsterRender||time!==lobsterRender.time||key!==lobsterRender.key){
        const id=lobsterRender&&time===lobsterRender.time?lobsterRender.id:lobsterFrameId++;
        const frame=lobster.beginFrame({id,seconds:time/1000});
        for(const p of frame.geometry){
          const values=Float32Array.from(p.positions,(v,i)=>v+anchor[i%3]);
          const b=uploads.upload(values,p.normals,p.indices,p.color,gl.DYNAMIC_DRAW);
          uploads.replace(lobsterBuffers,p.materialIndex,b);
        }
        nextLobster={id,time,key,frame};
      }
      let submitted=0;
      for(const b of uploads.values(lobsterBuffers)){
        if(drawUploadedGeometry(gl,b,posAttribLocation,colorAttribLocation,normalAttribLocation,emissionAttribLocation)){submitted++;drewSomething=true;}
      }
      companionStates.push({name:'openClawLobster',submitted,hasAnimation:true,animationTime:nextLobster.frame.pose.clipSeconds,clipName:nextLobster.frame.pose.clipName,animationFrameId:nextLobster.frame.pose.id,buffersUploaded:uploads.values(lobsterBuffers).length});
    }
    uploads.commit();
    lobsterRender=nextLobster;
    return { drewSomething, companionStates };
    } finally { uploads.rollback(); }
  }

  /**
   * Create WebGL buffers for transformed geometry with quaternion rotation
   * Uploads position/normal/index data for efficient indexed drawing
   *
   * @param {object} uploads - Candidate-owned WebGL transaction
   * @param {object} geometry - Parsed mesh geometry with positions/normals/indices
   * @param {number[]} anchor - World position [x,y,z]
   * @param {number} scale - Uniform scale factor
   * @param {object} transform - Node transform with translation/rotation/scale
   * @returns {object} Buffer object with WebGL handles and vertex/index counts
   */
  function createAndUploadTransformedGeometry(uploads, geometry, anchor, scale, transform) {
    const positions = geometry.positions;
    const normals = geometry.normals || null;
    const indices = geometry.indices || null;

    // glTF node local matrix is T*R*S; evaluate mesh-to-root, then scene anchor.
    const transformVec=(base,normal)=>{
      for(const {scale:s,rotation:[qx,qy,qz,qw],translation:t} of transform){
        if(s.some(x=>!Number.isFinite(x)||(normal&&Math.abs(x)<1e-10)))throw Error('Degenerate authored scale');
        const [x,y,z]=base.map((v,i)=>normal?v/s[i]:v*s[i]);
        const tx=2*(qy*z-qz*y),ty=2*(qz*x-qx*z),tz=2*(qx*y-qy*x);
        base=[x+qw*tx+qy*tz-qz*ty,y+qw*ty+qz*tx-qx*tz,z+qw*tz+qx*ty-qy*tx];
        if(!normal)base=base.map((v,i)=>v+t[i]);
      }
      if(normal){const n=Math.hypot(...base);return n>1e-10?base.map(v=>v/n):[0,1,0];}
      return base.map((v,i)=>v*scale+anchor[i]);
    };
    const transformedPositions=new Float32Array(positions.length),transformedNormals=normals?new Float32Array(normals.length):null;
    for(let i=0;i<positions.length;i+=3)transformedPositions.set(transformVec([positions[i],positions[i+1],positions[i+2]],false),i);
    if(normals)for(let i=0;i<normals.length;i+=3)transformedNormals.set(transformVec([normals[i],normals[i+1],normals[i+2]],true),i);

    return uploads.upload(transformedPositions,transformedNormals,indices,geometry.authoredColor,gl.STATIC_DRAW);
  }

  /**
   * Draws uploaded geometry buffer with proper attribute setup for holodeck shader
   * Sets up vertexAttribPointer calls for aPosition, aColor, aNormal, aEmission attributes
   * Assumes the room renderer's program is already bound via gl.useProgram()
   *
   * @param {object} uploads - Candidate-owned WebGL transaction
   * @param {object} bufferObj - Buffer object with positionBuffer/normalBuffer/indexBuffer from createAndUploadTransformedGeometry
   * @param {number} posAttribLocation - Attribute location for aPosition (from gl.getAttribLocation)
   * @param {number} colorAttribLocation - Attribute location for aColor (from gl.getAttribLocation)
   * @param {number} normalAttribLocation - Attribute location for aNormal (from gl.getAttribLocation)
   * @param {number} emissionAttribLocation - Attribute location for aEmission (from gl.getAttribLocation)
   * @returns {void}
   */
  function drawUploadedGeometry(gl, bufferObj, posAttribLocation, colorAttribLocation, normalAttribLocation, emissionAttribLocation) {
    if (!bufferObj || !bufferObj.positionBuffer || !Number.isInteger(bufferObj.vertexCount) || bufferObj.vertexCount<=0) return false;

    // Position attribute: aPosition (vec3 = x,y,z)
    gl.bindBuffer(gl.ARRAY_BUFFER, bufferObj.positionBuffer);
    gl.enableVertexAttribArray(posAttribLocation);
    gl.vertexAttribPointer(posAttribLocation, 3, gl.FLOAT, false, 0, 0); // 3 floats per vertex, no stride offset

    // Color attribute: aColor (vec3 = r,g,b) - use default white/grey for companions
    gl.disableVertexAttribArray(colorAttribLocation);
    if(bufferObj.color)gl.vertexAttrib3f(colorAttribLocation,...bufferObj.color);
    else gl.vertexAttrib3f(colorAttribLocation, 0.6, 0.65, 0.7); // Existing neutral fallback, no material import.

    // Normal attribute: aNormal (vec3) - bind if we have normals
    if (bufferObj.normalBuffer) {
      gl.bindBuffer(gl.ARRAY_BUFFER, bufferObj.normalBuffer);
      gl.enableVertexAttribArray(normalAttribLocation);
      gl.vertexAttribPointer(normalAttribLocation, 3, gl.FLOAT, false, 0, 0);
    } else {
      gl.disableVertexAttribArray(normalAttribLocation);
      gl.vertexAttrib3f(normalAttribLocation, 0, 1, 0); // Up vector fallback
    }

    // Emission attribute: aEmission (float) - companions don't emit light
    gl.disableVertexAttribArray(emissionAttribLocation);
    gl.vertexAttrib1f(emissionAttribLocation, 0.0);

    // Draw with indexed geometry if available (correct GLB mesh drawing)
    if (bufferObj.hasIndices && bufferObj.indexBuffer) {
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, bufferObj.indexBuffer);
      gl.drawElements(gl.TRIANGLES, bufferObj.indexCount, gl.UNSIGNED_SHORT, 0);
    } else {
      gl.drawArrays(gl.TRIANGLES, 0, bufferObj.vertexCount);
    }
    return true;
  }

  /**
   * Rotates normal vectors by quaternion (same as positions for pure rotation)
   * Used for lighting calculations on transformed geometry
   *
   * @param {Float32Array|number[]} normals - Normal vector array (x,y,z triples)
   * @param {number[]} quaternion - Rotation [x,y,z,w]
   * @returns {Float32Array} Rotated normals
   */
  function rotateNormalsByQuaternion(normals, [qx, qy, qz, qw]) {
    const xx = qx * qx, yy = qy * qy, zz = qz * qz;
    const xy = qx * qy, xz = qx * qz, yz = qy * qz;
    const wx = qw * qx, wy = qw * qy, wz = qw * qz;

    // Same rotation matrix as positions
    const rx = 1 - 2 * (yy + zz), ry = 2 * (xy - wz), rz = 2 * (xz + wy);
    const sx_rot = 2 * (xy + wz), sy_rot = 1 - 2 * (xx + zz), sz_rot = 2 * (yz - wx);
    const tx_rot = 2 * (xz - wy), ty_rot = 2 * (yz + wx), tz_rot = 1 - 2 * (xx + yy);

    const rotated = new Float32Array(normals.length);

    for (let i = 0; i < normals.length; i += 3) {
      const nx = normals[i], ny = normals[i + 1], nz = normals[i + 2];
      rotated[i] = nx * rx + ny * ry + nz * rz;
      rotated[i + 1] = nx * sx_rot + ny * sy_rot + nz * sz_rot;
      rotated[i + 2] = nx * tx_rot + ny * ty_rot + nz * tz_rot;
    }

    return rotated;
  }

  /**
   * Get animation frame verification data (sample poses at specific times)
   * Used for regression tests to prove animated joints move between frames
   *
   * @param {string} name - Companion name ('pylon' or 'stackyGold')
   * @param {number[]} timePoints - Animation times to sample in seconds
   * @returns {Array|null} Sampled animation data or null if not loaded
   */
  function getAnimationSamples(name, timePoints = [0, 0.5, 1.0]) {
    const companion = companions[name];
    if (!companion?.animation || !companion.glbData) return null;

    const samples = [];

    for (const time of timePoints) {
      const outTransforms = new Map();
      applyAnimationSamples(companion.animationSampling, companion.glbData, time, outTransforms);

      samples.push({
        time,
        channels: Array.from(outTransforms.entries()).map(([node, transform]) => ({
          node,
          translation: transform?.translation,
          rotation: transform?.rotation,
          scale: transform?.scale
        }))
      });
    }

    return samples;
  }

  /**
   * Get current companion states for debugging/telemetry
   */
  function getCompanionStatus() {
    const status = {};

    for (const [name, companion] of Object.entries(companions)) {
      status[name] = {
        loaded: companion?.loaded || false,
        meshCount: companion?.meshes?.length || 0,
        hasAnimation: !!companion?.animation,
        bufferCount: companion?.buffers?.size || 0,
        animationTime: companion?.animationTime || 0
      };
    }

    return status;
  }

  /**
   * Remove all companions and cleanup resources
   */
  function removeAll() {
    dispose();
  }

  /**
   * Disposes all WebGL resources and clears companion state
   * Properly cleans up per-mesh buffers and global companion data
   */
  function dispose() {
    if (disposed) return;

    disposed = true;

    // Delete per-companion mesh buffers first
    for (const [name, companion] of Object.entries(companions)) {
      if (companion?.buffers) {
        for (const bufferObj of companion.buffers.values()) disposeUploadedGeometry(gl,bufferObj);
        companion.buffers.clear();
      }
    }

    for(const b of lobsterBuffers.values())disposeUploadedGeometry(gl,b);
    lobsterBuffers.clear();lobsterRender=null;lobster=null;
    // Clear companion data (but don't delete references - let GC handle it)
    Object.keys(companions).forEach(name => {
      companions[name] = null;
    });
  }

  /**
   * Get current state for serialization/saving/verification
   */
  function getState() {
    return {
      loaded: [...Object.keys(companions).filter(k => companions[k] !== null),...(lobster?['openClawLobster']:[])],
      companionStatus: getCompanionStatus(),
      animationSamples: (name, timePoints) => getAnimationSamples(name, timePoints),
      disposed
    };
  }

  /** Vector addition [x,y,z] + [x,y,z] -> [x,y,z] */
  function add3(a, b) {
    return [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
  }

  return {
    loadCompanion,
    loadAllCompanions,
    updateCompanionAnimations,
    draw,
    getCompanionStatus,
    removeAll,
    dispose,
    getState,
    getAnimationSamples,
    setLobsterCue:(cue,t)=>lobster?.setCue(cue,t)??false
  };
}

// Export default for compatibility
const bufferFields=Object.freeze(['positionBuffer','normalBuffer','indexBuffer']);
function disposeUploadedGeometry(gl,b){
  for(const field of bufferFields){
    const handle=b?.[field];if(!handle)continue;
    b[field]=null;gl.deleteBuffer(handle);
  }
}

// GPU buffers are candidate-owned until a complete draw can commit all swaps.
// Staging/rollback is independent of optional WEBGL_lose_context.
export function createGeometryUploadTransaction(gl){
  const pending=new Set(), replacements=new Map();let finished=false;
  function upload(positions,normals,indices,color,usage){
    if(finished)throw Error('Upload transaction closed');
    const b={positionBuffer:null,normalBuffer:null,indexBuffer:null,vertexCount:positions.length/3,
      indexCount:indices?.length??0,hasIndices:!!indices,color};
    pending.add(b);
    const put=(field,target,data,mode)=>{
      if(!data)return;
      b[field]=gl.createBuffer();if(!b[field])throw Error('GPU buffer allocation failed');
      gl.bindBuffer(target,b[field]);gl.bufferData(target,data,mode);
      const error=gl.getError?.();
      if(typeof error==='number'&&error!==gl.NO_ERROR)throw Error('GPU buffer upload failed');
    };
    try{
      put('positionBuffer',gl.ARRAY_BUFFER,positions,usage);
      put('normalBuffer',gl.ARRAY_BUFFER,normals,usage);
      put('indexBuffer',gl.ELEMENT_ARRAY_BUFFER,indices,gl.STATIC_DRAW);
      return b;
    }catch(error){pending.delete(b);disposeUploadedGeometry(gl,b);throw error;}
  }
  function replace(cache,key,b){
    if(finished||!pending.has(b))throw Error('Upload transaction has no candidate');
    if(!replacements.has(cache))replacements.set(cache,new Map());
    const map=replacements.get(cache);
    if(map.has(key)||[...replacements.values()].some(x=>[...x.values()].includes(b)))throw Error('Duplicate geometry replacement');
    map.set(key,b);
  }
  function values(cache){return [...new Map([...cache,...(replacements.get(cache)??[])]).values()];}
  function commit(){
    if(finished)throw Error('Upload transaction closed');
    const retired=[];
    for(const [cache,map] of replacements)for(const [key,b] of map){
      if(cache.has(key))retired.push(cache.get(key));
      cache.set(key,b);pending.delete(b);
    }
    for(const b of retired)disposeUploadedGeometry(gl,b);
    rollback();
  }
  function rollback(){
    if(finished)return;
    finished=true;
    for(const b of pending)disposeUploadedGeometry(gl,b);
    pending.clear();replacements.clear();
  }
  return {upload,replace,values,commit,rollback};
}

export default { createHolodeck3DCompanionsScene };
