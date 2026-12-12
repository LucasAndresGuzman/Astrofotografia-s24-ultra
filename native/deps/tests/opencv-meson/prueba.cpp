// Homografía con RANSAC, transformación afín parcial, warpPerspective y un warper de
// stitching: lo que usa el registro de Siril. Devuelve 0 si la homografía recuperada es buena.
// También comprueba que una cv::Exception se puede capturar (Siril lo hace; en wasm exige
// compilar con excepciones nativas).
#include <opencv2/core.hpp>
#include <opencv2/imgproc.hpp>
#include <opencv2/calib3d.hpp>
#include <opencv2/stitching/warpers.hpp>
#include <vector>
int main() {
    cv::Mat H0 = (cv::Mat_<double>(3, 3) << 0.99, -0.05, 12.0, 0.05, 0.99, -7.5, 0, 0, 1);
    std::vector<cv::Point2f> a, b;
    cv::RNG rng(42);
    for (int i = 0; i < 60; i++) a.emplace_back(rng.uniform(0.f, 1000.f), rng.uniform(0.f, 800.f));
    cv::perspectiveTransform(a, b, H0);
    b[3] = {5, 5}; b[17] = {900, 10};                       // dos estrellas mal emparejadas
    cv::Mat H = cv::findHomography(a, b, cv::RANSAC, 1.0);
    cv::Mat A = cv::estimateAffinePartial2D(a, b);
    cv::Mat img(200, 200, CV_32F, cv::Scalar(0)), out;
    cv::warpPerspective(img, out, H, img.size(), cv::INTER_LINEAR);
    cv::detail::SphericalWarper w(1000.f);
    cv::Mat K = cv::Mat::eye(3, 3, CV_32F), R = cv::Mat::eye(3, 3, CV_32F);
    cv::Point2f p = w.warpPoint(cv::Point2f(10, 10), K, R);
    bool capturada = false;
    try {
        cv::Mat m(2, 2, CV_32F, cv::Scalar(1)), n(3, 3, CV_32F, cv::Scalar(1));
        cv::Mat r = m * n;                                  // tamaños incompatibles: lanza
    } catch (const cv::Exception &) {
        capturada = true;
    }
    return (!H.empty() && !A.empty() && cv::norm(H - H0) < 1e-3 && p.x == p.x && capturada) ? 0 : 1;
}
