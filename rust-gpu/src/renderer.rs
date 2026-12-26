//! WebGPU backend. Geometry stays resident across frames. We upload one small
//! camera uniform and an interleaved instance stream for each requested draw.
use crate::batches::{ADDITIVE, STRIDE, casts, shadow_changed, shadow_uses, transparent};
use bytemuck::cast_slice;
use glam::{Mat4, Vec3};
use std::collections::BTreeMap;
use wasm_bindgen::prelude::*;
use wgpu::{
    util::{BufferInitDescriptor, DeviceExt},
    *,
};

const SHADOW_SIZE: u32 = 2048;
const DEPTH: TextureFormat = TextureFormat::Depth24Plus;
const SAMPLES: u32 = 4;
const MAP: TextureFormat = TextureFormat::Rgba8UnormSrgb;
struct Mesh {
    vertices: Buffer,
    indices: Buffer,
    count: u32,
}

/// A colour map, a view and binding of each of its mip levels, and the binding of them all.
struct Map {
    texture: Texture,
    levels: Vec<(TextureView, BindGroup)>,
    bind: BindGroup,
}

struct Targets {
    depth: TextureView,
    color: TextureView,
}

fn attachment(
    device: &Device,
    width: u32,
    height: u32,
    format: TextureFormat,
    shadow: bool,
) -> TextureView {
    let mut usage = TextureUsages::RENDER_ATTACHMENT;
    if shadow {
        usage |= TextureUsages::TEXTURE_BINDING;
    }
    device
        .create_texture(&TextureDescriptor {
            label: Some(if shadow {
                "Key light depth"
            } else {
                "Desk MSAA"
            }),
            size: Extent3d {
                width,
                height,
                depth_or_array_layers: 1,
            },
            dimension: TextureDimension::D2,
            format,
            sample_count: if shadow { 1 } else { SAMPLES },
            mip_level_count: 1,
            usage,
            view_formats: &[],
        })
        .create_view(&Default::default())
}

impl Targets {
    fn new(d: &Device, c: &SurfaceConfiguration) -> Self {
        Self {
            color: attachment(d, c.width, c.height, c.format, false),
            depth: attachment(d, c.width, c.height, DEPTH, false),
        }
    }
}

#[wasm_bindgen]
pub struct Renderer {
    device: Device,
    queue: Queue,
    surface: Surface<'static>,
    config: SurfaceConfiguration,
    targets: Targets,
    light: Mat4,
    shadow: TextureView,
    caster_cache: Vec<f32>,
    phase: [RenderPipeline; 4],
    globals: BindGroup,
    shadow_bind: BindGroup,
    uniform: Buffer,
    instances: Buffer,
    meshes: BTreeMap<u32, Mesh>,
    texture_layout: BindGroupLayout,
    sampler: Sampler,
    textures: BTreeMap<u32, Map>,
    shrink: RenderPipeline,
}

fn layout(device: &Device, types: &[(BindingType, ShaderStages)]) -> BindGroupLayout {
    let entries: Vec<_> = types
        .iter()
        .enumerate()
        .map(|(i, (ty, visibility))| BindGroupLayoutEntry {
            binding: i as u32,
            visibility: *visibility,
            ty: *ty,
            count: None,
        })
        .collect();
    device.create_bind_group_layout(&BindGroupLayoutDescriptor {
        label: None,
        entries: &entries,
    })
}

fn bind(device: &Device, layout: &BindGroupLayout, resources: &[BindingResource<'_>]) -> BindGroup {
    let entries: Vec<_> = resources
        .iter()
        .enumerate()
        .map(|(i, resource)| BindGroupEntry {
            binding: i as u32,
            resource: resource.clone(),
        })
        .collect();
    device.create_bind_group(&BindGroupDescriptor {
        label: None,
        layout,
        entries: &entries,
    })
}

fn stream(d: &Device, size: u64) -> Buffer {
    d.create_buffer(&BufferDescriptor {
        label: Some("Desk transforms"),
        size,
        usage: BufferUsages::VERTEX | BufferUsages::COPY_DST,
        mapped_at_creation: false,
    })
}

fn pipeline(
    d: &Device,
    module: &ShaderModule,
    layout: &PipelineLayout,
    format: TextureFormat,
    phase: usize,
) -> RenderPipeline {
    let shadow = phase == 0;
    let blend = match phase {
        2 => Some(BlendState::PREMULTIPLIED_ALPHA_BLENDING),
        3 => Some(BlendState {
            color: BlendComponent {
                src_factor: BlendFactor::One,
                dst_factor: BlendFactor::One,
                operation: BlendOperation::Add,
            },
            // Light adds to the page behind the canvas too. Raising the canvas's
            // own alpha would cover a bright backdrop, and glow as a dark stain.
            alpha: BlendComponent {
                src_factor: BlendFactor::Zero,
                dst_factor: BlendFactor::One,
                operation: BlendOperation::Add,
            },
        }),
        _ => None,
    };
    let color = [Some(ColorTargetState {
        format,
        blend,
        write_mask: ColorWrites::ALL,
    })];
    d.create_render_pipeline(&RenderPipelineDescriptor{
        label:Some(["Sun shadow","Solid","Transparent","Light"][phase]),layout:Some(layout),
        vertex:VertexState{module,entry_point:Some(if shadow {"shadow_vertex"}else{"vertex"}),compilation_options:Default::default(),
            buffers:&[
                Some(VertexBufferLayout{array_stride:44,step_mode:VertexStepMode::Vertex,attributes:&vertex_attr_array![0=>Float32x3,1=>Float32x3,2=>Float32x2,3=>Float32x3]}),
                Some(VertexBufferLayout{array_stride:128,step_mode:VertexStepMode::Instance,attributes:&vertex_attr_array![4=>Float32x4,5=>Float32x4,6=>Float32x4,7=>Float32x4,8=>Float32x4,9=>Float32x4,10=>Float32x4,11=>Float32x4]}),
            ]},
        primitive:PrimitiveState {cull_mode:None,..Default::default()},
        depth_stencil:Some(DepthStencilState{format:DEPTH,depth_write_enabled:Some(phase<=1),depth_compare:Some(CompareFunction::LessEqual),
            stencil:Default::default(),bias:if shadow {DepthBiasState{constant:2,slope_scale:1.8,clamp:0.}}else{Default::default()}}),
        multisample:MultisampleState {count:if shadow {1}else{SAMPLES},..Default::default()},
        fragment:if shadow {None}else{Some(FragmentState{module,entry_point:Some("shade"),compilation_options:Default::default(),targets:&color})},
        multiview_mask:None,cache:None,
    })
}

#[wasm_bindgen]
pub async fn create_renderer(canvas: web_sys::HtmlCanvasElement) -> Result<Renderer, JsValue> {
    let (width, height) = (canvas.width().max(1), canvas.height().max(1));
    let instance = Instance::default();
    let surface = instance
        .create_surface(SurfaceTarget::Canvas(canvas))
        .map_err(|e| e.to_string())?;
    let adapter = instance
        .request_adapter(&RequestAdapterOptions {
            compatible_surface: Some(&surface),
            ..Default::default()
        })
        .await
        .map_err(|e| e.to_string())?;
    let (device, queue) = adapter
        .request_device(&DeviceDescriptor::default())
        .await
        .map_err(|e| e.to_string())?;
    let errors = device.push_error_scope(ErrorFilter::Validation);
    let mut config = surface
        .get_default_config(&adapter, width, height)
        .ok_or("Missing WebGPU canvas format")?;
    config.alpha_mode = CompositeAlphaMode::PreMultiplied;
    surface.configure(&device, &config);
    let targets = Targets::new(&device, &config);
    let shadow = attachment(&device, SHADOW_SIZE, SHADOW_SIZE, DEPTH, true);
    let light = Mat4::orthographic_rh(-5., 5., -5., 5., 0.1, 24.)
        * Mat4::look_at_rh(Vec3::new(-3., 6., 4.), Vec3::ZERO, Vec3::Y);
    let uniform = device.create_buffer(&BufferDescriptor {
        label: Some("Desk camera"),
        size: 144,
        usage: BufferUsages::UNIFORM | BufferUsages::COPY_DST,
        mapped_at_creation: false,
    });
    let instances = stream(&device, 65536);
    let sampler = device.create_sampler(&SamplerDescriptor {
        mag_filter: FilterMode::Linear,
        min_filter: FilterMode::Linear,
        mipmap_filter: MipmapFilterMode::Linear,
        address_mode_u: AddressMode::Repeat,
        address_mode_v: AddressMode::Repeat,
        anisotropy_clamp: 8,
        ..Default::default()
    });
    let compare = device.create_sampler(&SamplerDescriptor {
        compare: Some(CompareFunction::LessEqual),
        min_filter: FilterMode::Linear,
        mag_filter: FilterMode::Linear,
        ..Default::default()
    });
    let fragment = ShaderStages::FRAGMENT;
    let uniform_layout = layout(
        &device,
        &[(
            BindingType::Buffer {
                ty: BufferBindingType::Uniform,
                has_dynamic_offset: false,
                min_binding_size: None,
            },
            ShaderStages::VERTEX_FRAGMENT,
        )],
    );
    let textures = |sample_type| {
        (
            BindingType::Texture {
                sample_type,
                view_dimension: TextureViewDimension::D2,
                multisampled: false,
            },
            fragment,
        )
    };
    let shadow_layout = layout(
        &device,
        &[
            textures(TextureSampleType::Depth),
            (
                BindingType::Sampler(SamplerBindingType::Comparison),
                fragment,
            ),
        ],
    );
    let texture_layout = layout(
        &device,
        &[
            textures(TextureSampleType::Float { filterable: true }),
            (
                BindingType::Sampler(SamplerBindingType::Filtering),
                fragment,
            ),
        ],
    );
    let globals = bind(&device, &uniform_layout, &[uniform.as_entire_binding()]);
    let shadow_bind = bind(
        &device,
        &shadow_layout,
        &[
            BindingResource::TextureView(&shadow),
            BindingResource::Sampler(&compare),
        ],
    );
    let shadow_pipe = device.create_pipeline_layout(&PipelineLayoutDescriptor {
        label: None,
        bind_group_layouts: &[Some(&uniform_layout)],
        immediate_size: 0,
    });
    let main_pipe = device.create_pipeline_layout(&PipelineLayoutDescriptor {
        label: None,
        bind_group_layouts: &[
            Some(&uniform_layout),
            Some(&shadow_layout),
            Some(&texture_layout),
        ],
        immediate_size: 0,
    });
    let module = device.create_shader_module(ShaderModuleDescriptor {
        label: Some("Studio"),
        source: ShaderSource::Wgsl(include_str!("studio.wgsl").into()),
    });
    let phase = std::array::from_fn(|idx| {
        pipeline(
            &device,
            &module,
            if idx == 0 { &shadow_pipe } else { &main_pipe },
            config.format,
            idx,
        )
    });
    let shrink = {
        let module = device.create_shader_module(ShaderModuleDescriptor {
            label: Some("Smaller map"),
            source: ShaderSource::Wgsl(include_str!("shrink.wgsl").into()),
        });
        let layout = device.create_pipeline_layout(&PipelineLayoutDescriptor {
            label: None,
            bind_group_layouts: &[Some(&texture_layout)],
            immediate_size: 0,
        });
        device.create_render_pipeline(&RenderPipelineDescriptor {
            label: Some("Smaller map"),
            layout: Some(&layout),
            vertex: VertexState {
                module: &module,
                entry_point: Some("vertex"),
                compilation_options: Default::default(),
                buffers: &[],
            },
            primitive: Default::default(),
            depth_stencil: None,
            multisample: Default::default(),
            fragment: Some(FragmentState {
                module: &module,
                entry_point: Some("fragment"),
                compilation_options: Default::default(),
                targets: &[Some(MAP.into())],
            }),
            multiview_mask: None,
            cache: None,
        })
    };
    let mut renderer = Renderer {
        device,
        queue,
        surface,
        config,
        targets,
        light,
        shadow,
        caster_cache: vec![],
        phase,
        globals,
        shadow_bind,
        uniform,
        instances,
        meshes: BTreeMap::new(),
        texture_layout,
        sampler,
        textures: BTreeMap::new(),
        shrink,
    };
    renderer.texture(0, 1, 1, &[255; 4]);
    if let Some(error) = errors.pop().await {
        return Err(JsValue::from_str(&error.to_string()));
    }
    Ok(renderer)
}

#[wasm_bindgen]
impl Renderer {
    pub fn resize(&mut self, width: u32, height: u32) {
        if width == 0 || height == 0 || (width == self.config.width && height == self.config.height)
        {
            return;
        }
        self.config.width = width;
        self.config.height = height;
        self.surface.configure(&self.device, &self.config);
        self.targets = Targets::new(&self.device, &self.config);
    }

    /// Empty indices keep the triangles already here. A recoloured mesh still
    /// casts the same shadow, so only `moved` ones can invalidate it.
    pub fn mesh(&mut self, id: u32, vertices: &[f32], indices: &[u32], moved: bool) {
        if vertices.is_empty()
            || !vertices.len().is_multiple_of(11)
            || (indices.is_empty() && !self.meshes.contains_key(&id))
        {
            return;
        }
        if moved && shadow_uses(&self.caster_cache, id) {
            self.caster_cache.clear();
        }
        // The mouse cable and key labels can deform while dragging. Reuse
        // their buffers rather than allocating two GPUBuffer objects per frame.
        if let Some(mesh) = self.meshes.get_mut(&id)
            && mesh.vertices.size() == std::mem::size_of_val(vertices) as u64
            && (indices.is_empty() || mesh.indices.size() == std::mem::size_of_val(indices) as u64)
        {
            self.queue
                .write_buffer(&mesh.vertices, 0, cast_slice(vertices));
            if !indices.is_empty() {
                self.queue
                    .write_buffer(&mesh.indices, 0, cast_slice(indices));
            }
            return;
        }
        let buffer = |contents, usage| {
            self.device.create_buffer_init(&BufferInitDescriptor {
                label: None,
                contents,
                usage: usage | BufferUsages::COPY_DST,
            })
        };
        self.meshes.insert(
            id,
            Mesh {
                vertices: buffer(cast_slice(vertices), BufferUsages::VERTEX),
                indices: buffer(cast_slice(indices), BufferUsages::INDEX),
                count: indices.len() as u32,
            },
        );
    }

    pub fn remove_mesh(&mut self, id: u32) {
        self.meshes.remove(&id);
    }
    pub fn remove_texture(&mut self, id: u32) {
        if id != 0 {
            self.textures.remove(&id);
        }
    }

    /// Raw RGBA pixels, first row first.
    pub fn texture(&mut self, id: u32, width: u32, height: u32, pixels: &[u8]) {
        if width == 0 || height == 0 || pixels.len() != width as usize * height as usize * 4 {
            return;
        }
        let texture = self.map(id, width, height);
        self.queue.write_texture(
            texture.as_image_copy(),
            pixels,
            TexelCopyBufferLayout {
                offset: 0,
                bytes_per_row: Some(4 * width),
                rows_per_image: Some(height),
            },
            texture.size(),
        );
        self.shrink(id);
    }

    /// The same for a canvas or a decoded picture, copied on the GPU. Reading the
    /// pixels back instead makes the page wait for everything the GPU still has to do.
    pub fn canvas(&mut self, id: u32, source: web_sys::HtmlCanvasElement, flip: bool) {
        self.picture(id, ExternalImageSource::HTMLCanvasElement(source), flip);
    }
    pub fn bitmap(&mut self, id: u32, source: web_sys::ImageBitmap, flip: bool) {
        self.picture(id, ExternalImageSource::ImageBitmap(source), flip);
    }

    pub fn draw(&mut self, camera: &[f32], instances: &[f32]) -> Result<(), JsValue> {
        if camera.len() != 20 || !instances.len().is_multiple_of(STRIDE) {
            return Err("Invalid camera or instance buffer".into());
        }
        let frame = match self.surface.get_current_texture() {
            CurrentSurfaceTexture::Success(tex) | CurrentSurfaceTexture::Suboptimal(tex) => tex,
            CurrentSurfaceTexture::Timeout | CurrentSurfaceTexture::Occluded => return Ok(()),
            CurrentSurfaceTexture::Outdated => {
                self.surface.configure(&self.device, &self.config);
                return Ok(());
            }
            _ => return Err("Desk WebGPU surface lost".into()),
        };
        let mut data = [0.; 36];
        data[..20].copy_from_slice(camera);
        data[20..].copy_from_slice(&self.light.to_cols_array());
        self.queue.write_buffer(&self.uniform, 0, cast_slice(&data));
        let bytes = cast_slice::<f32, u8>(instances);
        if bytes.len() as u64 > self.instances.size() {
            self.instances = stream(&self.device, bytes.len().next_power_of_two() as u64);
        }
        if !bytes.is_empty() {
            self.queue.write_buffer(&self.instances, 0, bytes);
        }
        let mut encoder = self
            .device
            .create_command_encoder(&CommandEncoderDescriptor {
                label: Some("Desk frame"),
            });
        let view = frame.texture.create_view(&Default::default());
        if shadow_changed(&mut self.caster_cache, instances) {
            let mut pass = encoder.begin_render_pass(&RenderPassDescriptor {
                label: Some("Light depth"),
                depth_stencil_attachment: Some(depth_target(&self.shadow, StoreOp::Store)),
                ..Default::default()
            });
            self.draw_batches(&mut pass, instances, 0);
        }
        {
            let mut pass = encoder.begin_render_pass(&RenderPassDescriptor {
                label: Some("Desk color"),
                color_attachments: &[Some(RenderPassColorAttachment {
                    view: &self.targets.color,
                    depth_slice: None,
                    resolve_target: Some(&view),
                    ops: Operations {
                        load: LoadOp::Clear(Color::TRANSPARENT),
                        store: StoreOp::Discard,
                    },
                })],
                depth_stencil_attachment: Some(depth_target(&self.targets.depth, StoreOp::Discard)),
                ..Default::default()
            });
            self.draw_batches(&mut pass, instances, 1);
            self.draw_batches(&mut pass, instances, 2);
        }
        self.queue.submit([encoder.finish()]);
        self.queue.present(frame);
        Ok(())
    }
}

fn depth_target(view: &TextureView, store: StoreOp) -> RenderPassDepthStencilAttachment<'_> {
    RenderPassDepthStencilAttachment {
        view,
        depth_ops: Some(Operations {
            load: LoadOp::Clear(1.),
            store,
        }),
        stencil_ops: None,
    }
}

impl Renderer {
    /// The texture kept for `id`. Coffee and screens repaint the same map many
    /// times a second, so one of the right size is used again.
    fn map(&mut self, id: u32, width: u32, height: u32) -> Texture {
        let fits = |map: &Map| map.texture.width() == width && map.texture.height() == height;
        if !self.textures.get(&id).is_some_and(fits) {
            let texture = self.device.create_texture(&TextureDescriptor {
                label: Some("Desk map"),
                size: Extent3d {
                    width,
                    height,
                    depth_or_array_layers: 1,
                },
                dimension: TextureDimension::D2,
                format: MAP,
                mip_level_count: 1 + width.max(height).ilog2(),
                sample_count: 1,
                usage: TextureUsages::COPY_DST
                    | TextureUsages::TEXTURE_BINDING
                    | TextureUsages::RENDER_ATTACHMENT,
                view_formats: &[],
            });
            let bound = |view: &TextureView| {
                bind(
                    &self.device,
                    &self.texture_layout,
                    &[
                        BindingResource::TextureView(view),
                        BindingResource::Sampler(&self.sampler),
                    ],
                )
            };
            let levels: Vec<_> = (0..texture.mip_level_count())
                .map(|base_mip_level| {
                    let view = texture.create_view(&TextureViewDescriptor {
                        base_mip_level,
                        mip_level_count: Some(1),
                        ..Default::default()
                    });
                    let bind = bound(&view);
                    (view, bind)
                })
                .collect();
            let all = bound(&texture.create_view(&Default::default()));
            self.textures.insert(
                id,
                Map {
                    texture,
                    levels,
                    bind: all,
                },
            );
        }
        self.textures[&id].texture.clone()
    }

    fn picture(&mut self, id: u32, source: ExternalImageSource, flip_y: bool) {
        let (width, height) = (source.width(), source.height());
        if width == 0 || height == 0 {
            return;
        }
        let texture = self.map(id, width, height);
        self.queue.copy_external_image_to_texture(
            &CopyExternalImageSourceInfo {
                source,
                origin: Origin2d::ZERO,
                flip_y,
            },
            CopyExternalImageDestInfo {
                texture: &texture,
                mip_level: 0,
                origin: Origin3d::ZERO,
                aspect: TextureAspect::All,
                color_space: PredefinedColorSpace::Srgb,
                premultiplied_alpha: false,
            },
            texture.size(),
        );
        self.shrink(id);
    }

    /// Draws each smaller mip level from the one above it.
    fn shrink(&self, id: u32) {
        let levels = &self.textures[&id].levels;
        if levels.len() < 2 {
            return;
        }
        let mut encoder = self.device.create_command_encoder(&Default::default());
        for pair in levels.windows(2) {
            let mut pass = encoder.begin_render_pass(&RenderPassDescriptor {
                label: Some("Smaller map"),
                color_attachments: &[Some(RenderPassColorAttachment {
                    view: &pair[1].0,
                    depth_slice: None,
                    resolve_target: None,
                    ops: Operations {
                        load: LoadOp::Clear(Color::TRANSPARENT),
                        store: StoreOp::Store,
                    },
                })],
                ..Default::default()
            });
            pass.set_pipeline(&self.shrink);
            pass.set_bind_group(0, &pair[0].1, &[]);
            pass.draw(0..3, 0..1);
        }
        self.queue.submit([encoder.finish()]);
    }

    // Instance ranges are offsets in the shared per-frame stream. Keeping the
    // bridge's order preserves transparent compositing and batches repeated keys.
    fn draw_batches(&self, pass: &mut RenderPass, data: &[f32], stage: usize) {
        pass.set_bind_group(0, &self.globals, &[]);
        if stage != 0 {
            pass.set_bind_group(1, &self.shadow_bind, &[]);
        }
        pass.set_vertex_buffer(1, self.instances.slice(..));
        let mut active_pipeline = usize::MAX;
        let mut active_texture = u32::MAX;
        let mut active_mesh = u32::MAX;
        let mut i = 0;
        let records = data.as_chunks::<STRIDE>().0;
        while i < records.len() {
            let row = &records[i];
            let first = i;
            i += 1;
            let flags = row[27] as u32;
            let transparent = transparent(flags);
            if (stage == 0 && !casts(row))
                || (stage == 1 && transparent)
                || (stage == 2 && !transparent)
            {
                continue;
            }
            let mesh_id = row[25] as u32;
            let Some(mesh) = self.meshes.get(&mesh_id) else {
                continue;
            };
            let texture = row[26] as u32;
            while i < records.len()
                && records[i][25..28] == row[25..28]
                && (stage != 0 || casts(&records[i]))
            {
                i += 1;
            }
            let pipeline = if stage == 2 && flags & ADDITIVE != 0 {
                3
            } else {
                stage
            };
            if pipeline != active_pipeline {
                pass.set_pipeline(&self.phase[pipeline]);
                active_pipeline = pipeline;
            }
            if stage != 0 && active_texture != texture {
                pass.set_bind_group(
                    2,
                    &self
                        .textures
                        .get(&texture)
                        .unwrap_or(&self.textures[&0])
                        .bind,
                    &[],
                );
                active_texture = texture;
            }
            if mesh_id != active_mesh {
                pass.set_vertex_buffer(0, mesh.vertices.slice(..));
                pass.set_index_buffer(mesh.indices.slice(..), IndexFormat::Uint32);
                active_mesh = mesh_id;
            }
            pass.draw_indexed(0..mesh.count, 0, first as u32..i as u32);
        }
    }
}
