fn material(input: MaterialIn) -> vec4<f32> {
    let cover_opacity = 1.0 - smoothstep(0.02, 0.35, frame.shape.y);
    let edge_coverage = 1.0 - smoothstep(0.0, 1.0, body_sdf_exact(input.px));
    let backdrop_color = sample_backdrop(input.px);
    // 底片接近纯黑或纯白时，保留一部分皮肤底色，避免图标和文字融入桌面。
    let luma = dot(backdrop_color, vec3<f32>(0.2126, 0.7152, 0.0722));
    let alpha = cover_opacity * edge_coverage * (0.45 / max(luma, 1.0 - luma));
    return vec4<f32>(backdrop_color * alpha, alpha);
}
