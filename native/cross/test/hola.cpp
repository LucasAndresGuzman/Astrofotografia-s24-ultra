#include <string>
#include <thread>
#include <vector>
extern "C" int holacpp_suma(int n) {
    std::vector<int> v(n);
    std::thread t([&] { for (int i = 0; i < n; ++i) v[i] = i; });
    t.join();
    int s = 0; for (int x : v) s += x;
    return s + (int)std::to_string(s).size();
}
