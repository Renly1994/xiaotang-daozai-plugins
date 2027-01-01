// Test the unmodified v0.6.80 status and canvas modules, not the Windows GUI.
#![allow(dead_code, unused_imports)]
mod plugin_status;
mod plugin_canvas;
// These UI-only dependencies are not used by this plugin; fail if a fixture tries to use them.
mod pet_expressions {
    #[derive(Clone, Copy, Debug, PartialEq, Eq)]
    pub enum Expression {}
    impl Expression {
        pub const ALL: [Self; 0] = [];
        pub fn key(self) -> &'static str { match self {} }
    }
}
mod plugin_setting_catalog {
    pub fn icon_path(_: &str) -> Option<&'static str> { panic!("icon not supported in this fixture") }
}
use chrono::{DateTime, Utc};
use plugin_canvas::{Canvas, Kind, Node};
use plugin_status::PluginStatus;
use serde_json::Value;

fn visible(nodes: &[Node], out: &mut Vec<String>) {
    for node in nodes {
        // Same zero-opacity skip as plugin_canvas_ui.rs v0.6.80.
        if node.style.opacity.initial() == 0.0 { continue; }
        match &node.kind {
            Kind::Text { text, .. } => out.push(text.clone()),
            Kind::Group { group, .. } => visible(group, out),
            _ => {}
        }
    }
}
fn texts(canvas: &Canvas, t: i64) -> Vec<String> {
    let (render, _) = canvas.evaluate(DateTime::<Utc>::from_timestamp(t,0).unwrap(),1.0);
    let mut found=Vec::new();
    visible(&render.nodes, &mut found);
    found
}
fn check(label: &str, actual: &[String], expected: &Value, excluded: &Value) {
    for x in expected.as_array().unwrap() {
        assert!(actual.iter().any(|s|s==x.as_str().unwrap()), "{label}: missing {x} in {actual:?}");
    }
    for x in excluded.as_array().unwrap() {
        assert!(!actual.iter().any(|s|s==x.as_str().unwrap()), "{label}: stale {x} in {actual:?}");
    }
}
fn main() {
    let args: Vec<_> = std::env::args().collect();
    let tests: Value=serde_json::from_slice(&std::fs::read(&args[1]).unwrap()).unwrap();
    for case in tests.as_array().unwrap() {
        let name=case["name"].as_str().unwrap();
        let result=&case["output"];
        let status: PluginStatus=serde_json::from_value(result["status"].clone()).unwrap();
        status.validate().unwrap();
        let canvas=Canvas::parse(result["canvas"].clone()).unwrap();
        let pinned=&result["pinned"]["canvas"];
        let frames=if pinned.is_null(){vec![]}else if let Some(list)=pinned.as_array(){list.clone()}else{vec![pinned.clone()]};
        let frames: Vec<_>=frames.into_iter().map(|v|Canvas::parse_pinned(v).unwrap().1).collect();
        for point in case["points"].as_array().unwrap() {
            let t=point["time"].as_i64().unwrap();
            let tag=format!("{name} +{}", t-1_800_000_000);
            // Mirrors status_page's fresh_at check with the SAME cached output.
            let fresh=status.fresh_at(t);
            assert_eq!(fresh, point["fresh"].as_bool().unwrap(), "{tag}: whole snapshot expiry");
            if fresh {
                check(&tag,&texts(&canvas,t),&point["page"],&point["not_page"]);
                if name=="review-cached" && t==1_800_000_009 {
                    let (_, repaint)=canvas.evaluate(DateTime::<Utc>::from_timestamp(t,0).unwrap(),1.0);
                    assert!(repaint.is_some_and(|d|d.as_millis()<=1000), "{tag}: no host repaint at expiry");
                }
            }
            // Pinned output may remain cached independently. Its bindings must suppress stale data even then.
            let ons: Vec<String>=frames.iter().flat_map(|f|texts(f,t)).collect();
            check(&tag,&ons,&point["pin"],&point["not_pin"]);
            if point["empty_pin"].as_bool()==Some(true) { assert!(ons.is_empty(), "{tag}: {ons:?}"); }
            println!("PASS {tag}");
        }
    }
}
