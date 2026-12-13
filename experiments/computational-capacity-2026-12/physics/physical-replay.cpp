#include "HumanModelData.hpp"
#include <cstdio>

int main() {
    HumanModelData model;
    if (!model.load("/tmp/human-physical.dbhuman")) return 1;

    FILE* f = fopen("/tmp/physical-mesh.bin","wb");
    if (!f) return 2;

    unsigned int header[] = {
        model.frameCount,
        static_cast<unsigned int>(model.vertices.size())
    };
    fwrite(header,sizeof(unsigned int),2,f);

    std::vector<float> vertices;

    for (unsigned int i=0;i<model.frameCount;++i) {
        model.skin(float(i)/model.frameCount,0,0,vertices);
        fwrite(vertices.data(),sizeof(float),vertices.size(),f);
    }

    fclose(f);
    printf("NATIVE_SKIN_OK frames=%u vertices=%zu\n",
           model.frameCount,model.vertices.size());
}
