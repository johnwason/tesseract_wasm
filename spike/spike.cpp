#include <atomic>
#include <cstdio>
#include <future>
#include <map>
#include <memory>
#include <stdexcept>
#include <string>
#include <thread>
#include <vector>
#include <functional>

// Mimic static plugin registration
struct Base { virtual ~Base() = default; virtual std::string name() const = 0; };
using Reg = std::map<std::string, std::function<std::shared_ptr<Base>()>>;
Reg& reg() { static Reg r; return r; }
struct A : Base { std::string name() const override { return "A"; } };
static const bool a_reg = (reg()["A"] = [] { return std::make_shared<A>(); }, true);

int main() {
  std::atomic<int> sum{0};
  std::vector<std::thread> ts;
  for (int i = 0; i < 4; ++i) ts.emplace_back([&, i] { sum += i; });
  for (auto& t : ts) t.join();
  auto f = std::async(std::launch::async, [] { throw std::runtime_error("from thread"); return 1; });
  std::string caught;
  try { (void)f.get(); } catch (const std::exception& e) { caught = e.what(); }
  printf("sum=%d caught='%s' hw=%u plugin=%s\n", sum.load(), caught.c_str(),
         std::thread::hardware_concurrency(), reg().at("A")()->name().c_str());
  return (sum == 6 && caught == "from thread") ? 0 : 1;
}
