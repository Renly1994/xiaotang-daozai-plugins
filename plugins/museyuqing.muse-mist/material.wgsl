// 暮雾 · 液态玻璃 1.0.7  |  MIT  |  Daozai API 1
const MIST_Y = vec3<f32>(0.2126,0.7152,0.0722);

// 平滑区域保留近场底片。高频区域增加外环权重，减少透出的字形。
fn plate(p: vec2<f32>, radius: f32) -> vec3<f32> {
    let center = sample_backdrop(p);
    if (radius < 0.01) { return center; }
    var core = center;
    var ring = vec3<f32>(0.0);
    var ring_color = vec3<f32>(0.0);
    var a = vec2<f32>(0.77,0.25)*radius;
    var b = vec2<f32>(1.37,-0.49)*radius;
    var c = vec2<f32>(1.12,1.58)*radius;
    var e = vec2<f32>(2.52,0.37)*radius;
    var contrast = 0.0;
    for(var j=0u; j<4u; j++){
        let v = sample_backdrop(p+a);
        core += v;
        contrast += abs(dot(v-center,MIST_Y));
        // 对相邻四点削去孤立极值，弱化亮字和暗字笔画。
        let u = sample_backdrop(p+b);
        let w = sample_backdrop(p+c);
        let z = sample_backdrop(p+e);
        ring_color += v+u+w+z;
        let hi = max(max(v,u),max(w,z));
        let lo = min(min(v,u),min(w,z));
        ring += v+u+w+z-hi-lo;
        a = vec2<f32>(-a.y,a.x);
        b = vec2<f32>(-b.y,b.x);
        c = vec2<f32>(-c.y,c.x);
        e = vec2<f32>(-e.y,e.x);
    }
    core *= 0.2;
    ring /= 8.0;
    let detail = contrast*0.25+abs(dot(core-ring,MIST_Y));
    // 亮度仍按局部对比自适应；色度只做固定权重的非负平均，避免逐通道去极值产生额外色偏。
    let luma = mix(dot(core,MIST_Y),dot(ring,MIST_Y),0.12+0.72*smoothstep(0.012,0.16,detail));
    let blended_color = mix(core,ring_color*0.0625,0.45);
    let chroma = blended_color-vec3<f32>(dot(blended_color,MIST_Y));
    return vec3<f32>(luma)+chroma;
}

// 清单索引按显示顺序排列。
// 0  density
// 1  gray-fog
// 2  color
// 3  shoulder
// 4  lift
// 5  blur
// 6  bend
// 7  side-bend
// 8  vertical-bend
// 9  center-lens
// 10  rim
fn material(i: MaterialIn) -> vec4<f32> {
    let p = i.px;
    let d = body_sdf_exact(p);
    if (d >= 0.75) { return vec4<f32>(0.0); }
    let dpi = max(frame.env.z,0.25);
    let depth = max(-d,0.0)/dpi;
    let short_side = min(frame.body.z,frame.body.w)/dpi;
    let width = clamp(short_side*0.43,1.0,42.0);
    var n = vec2<f32>(0.0);
    if (depth < width) {
        let dx = vec2<f32>(0.75*dpi,0.0);
        let g = vec2<f32>(body_sdf_exact(p+dx)-body_sdf_exact(p-dx),
                          body_sdf_exact(p+dx.yx)-body_sdf_exact(p-dx.yx));
        n = g/max(length(g),0.001);
    }
    // 近边缘弯折较快，内侧缓慢归零。运动只调制位移，不改变光源。
    let falloff = 1.0-smoothstep(0.0,width,depth);
    let bend = falloff/(1.0+depth*0.33+depth*depth*0.016);
    let motion_gain = 1.0+0.08*clamp(abs(frame.motion.z),0.0,1.0);
    // 水平和垂直轮廓法线独立加权，角部平滑混合。
    let side = 1.0+0.01*(param(7u)*n.x*n.x+param(8u)*n.y*n.y);
    let offset = min(param(6u)*motion_gain*side,short_side*min(0.55,0.35*side))*bend;
    // 中央透镜向岛体中心采样，产生轻微放大；收起更强、展开弱化，临近边缘平滑归零。
    let center = frame.body.xy+0.5*frame.body.zw;
    let half_size = max(0.5*frame.body.zw,vec2<f32>(1.0));
    let radial = length((p-center)/half_size);
    let center_weight = (1.0-smoothstep(0.44,1.02,radial))*smoothstep(0.0,4.0,depth);
    let center_gain = 0.38*param(9u)*0.01*(1.0-0.85*clamp(frame.shape.y,0.0,1.0));
    let q = p-n*offset*dpi-(p-center)*center_gain*center_weight;
    let raw = plate(q,param(5u)*dpi*(1.0+0.32*bend));
    let y = dot(raw,MIST_Y);
    let light = select(0.0,1.0,frame.motion.y>0.5);
    let opened = clamp(frame.shape.y,0.0,1.0);
    let density = param(0u)*0.01;
    let compress = param(3u)*0.01;
    let lift = param(4u)*0.01;
    // 灰雾在限亮直通与平滑曲线间插值。底色只调明暗反差。
    let top = 0.96-compress*(0.17+0.065*opened);
    let low = 0.023+0.115*lift;
    let dark_max = 0.425-0.05*compress;
    let clear = mix(min(low+(1.0-low)*max(y,0.0),dark_max),clamp(y,0.43,top),light);
    let pale = 0.485+(top-0.485)*smoothstep(0.23,1.04,y);
    let dark = low+(dark_max-low)*y*(1.55-0.55*y);
    let fog = clamp(param(1u)*0.01,0.0,1.0);
    let ground = mix(0.235,0.645,light);
    let curve = mix(clear,mix(dark,pale,light),fog);
    // 以 1.0.6 清透配置的 27% 为反差中点。满雾保留旧版亮度曲线。
    let reference = 27.0*0.01;
    let amount = (density-reference*(1.0-fog))*mix(0.46,0.62,light);
    let tone = clamp(mix(curve,ground,amount),mix(low,0.43,light),mix(dark_max,top,light));
    // 固定旧版清透基准的透色系数。色彩滑块不改变底板亮度，末端仍限制色域。
    let diff = raw-vec3<f32>(y);
    let gain = param(2u)*0.01*(1.0-reference*0.68);
    var rgb = vec3<f32>(tone)+diff*gain+vec3<f32>(0.00145);
    // 单一连续反射面。中性白光，背光侧弱反射，不染色或绘制线条。
    let facing = dot(n,normalize(vec2<f32>(-0.45,-0.65)));
    let sheen = 0.32+0.68*pow(max(facing,0.0),2.0)+0.52*pow(max(-facing,0.0),3.0);
    let path = exp(-depth/9.0)*falloff;
    let fresnel = (0.39*exp(-depth/1.32)+0.61*path)*sheen;
    let illumination = param(10u)*0.01;
    rgb *= 1.0-illumination*path*(0.12-0.07*facing);
    rgb = mix(rgb,vec3<f32>(0.905),illumination*fresnel*(1.0-0.62*y));
    let transmission = path*(1.0-smoothstep(0.70,1.0,y));
    rgb += illumination*transmission*vec3<f32>(0.143);
    let neutral = dot(rgb,MIST_Y);
    let delta = rgb-vec3<f32>(neutral);
    let upper = (1.0-neutral)/max(0.001,max(delta.r,max(delta.g,delta.b)));
    let lower = neutral/max(0.001,-min(delta.r,min(delta.g,delta.b)));
    rgb = vec3<f32>(neutral)+delta*min(1.0,min(upper,lower));
    let alpha = 1.0-smoothstep(-0.75,0.75,d);
    return vec4<f32>(clamp(rgb,vec3<f32>(0.0),vec3<f32>(1.0))*alpha,alpha);
}
