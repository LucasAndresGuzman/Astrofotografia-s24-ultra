#include <math.h>
#include <pthread.h>
#include <stdio.h>
#include <android/api-level.h>

static void *trabajo(void *arg) { *(double *)arg = sqrt(2.0); return NULL; }

int main(void) {
    double r = 0; pthread_t t;
    pthread_create(&t, NULL, trabajo, &r);
    pthread_join(t, NULL);
    printf("hola desde Android API %d (compilado para %d): sqrt(2)=%.6f\n",
           android_get_device_api_level(), __ANDROID_API__, r);
    return 0;
}
