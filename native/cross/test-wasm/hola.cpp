#include <algorithm>
#include <vector>
// Devuelve el primer elemento por 10000 + el último, tras ordenar (comprueba libc++ en wasm).
extern "C" int suma_ordenada(int *v, int n) {
	std::vector<int> w(v, v + n);
	std::sort(w.begin(), w.end());
	return w.front() * 10000 + w.back();
}
