#include <yaml-cpp/yaml.h>
#include <cstdio>
#include <cmath>
int main(){
  double v = 0.70710678118654757;
  YAML::Node n; n["w"] = v; n["z"] = 1e-17; n["a"]=0.5;
  YAML::Emitter e; e << n;
  printf("emit: %s\n", e.c_str());
  YAML::Node r = YAML::Load(e.c_str());
  printf("w=%.17g z=%.17g a=%.17g\n", r["w"].as<double>(), r["z"].as<double>(), r["a"].as<double>());
  printf("direct as: %.17g\n", n["w"].as<double>());
}
