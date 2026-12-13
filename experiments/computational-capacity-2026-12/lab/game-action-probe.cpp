
#define main original_checkpoint_test
#include "/Users/joelgutierrez/Projects/data-game-latest-main/tests/data_engine_checkpoint_test.cpp"
#undef main

#include <memory>
#include <array>

int main(){
    using namespace data_engine;
    using namespace data_engine::counterfactual;

    auto initial=std::make_unique<DataEngine>();
    initial->startGeneratedScenario(424242,3);

    for(int t=0;t<120;t++)
        initial->step(commandForTick(t,0));

    auto checkpoint=std::make_unique<DataEngine::Checkpoint>(
        initial->checkpoint());

    
    auto report=[](const char* label,const GameState& s){
        std::fprintf(stderr,
            "%s grabbed=%d secret=%d tree=%d ledge=%d grounded=%d vacuum=%d lunge=%d cooldown=%.6f battery=%.6f souls=%d sequence=%d visualTimer=%.6f\n",
            label,
            s.player.grabbedByTarget,
            s.player.inSecretRoom,
            s.player.treeClimbing,
            s.player.ledgeHanging,
            s.player.grounded,
            s.vacuum.active,
            s.meleeVisual.airLungeLandingPending,
            s.meleeCooldown,
            s.player.battery,
            s.player.souls,
            int(s.meleeVisual.actionSequence),
            s.meleeVisual.visualTimer);
    };

    report("BEFORE",checkpoint->game.state);

auto candidates=defaultCandidates();
    std::array<std::unique_ptr<DataEngine>,4> engines;

    for(auto& e:engines){
        e=std::make_unique<DataEngine>();
        e->restore(*checkpoint);
    }

    std::puts("tick,a,b,digest,runtime,events,checkpoint,pos_delta,vel_delta");

    for(int t=0;t<120;t++){
        for(int i=0;i<4;i++)
            {
            engines[i]->step(commandFor(candidates[i].action,t));
            if(t==0){
                auto c=engines[i]->checkpoint();
                report(candidates[i].name.c_str(),c.game.state);
            }
        }

        for(int i=0;i<4;i++){
            for(int j=i+1;j<4;j++){
                auto a=std::make_unique<DataEngine::Checkpoint>(
                    engines[i]->checkpoint());
                auto b=std::make_unique<DataEngine::Checkpoint>(
                    engines[j]->checkpoint());

                auto p=a->game.state.player.pos;
                auto q=b->game.state.player.pos;
                auto v=a->game.state.player.vel;
                auto w=b->game.state.player.vel;

                double dp=std::sqrt(
                    (p.x-q.x)*(p.x-q.x)+
                    (p.y-q.y)*(p.y-q.y)+
                    (p.z-q.z)*(p.z-q.z));

                double dv=std::sqrt(
                    (v.x-w.x)*(v.x-w.x)+
                    (v.y-w.y)*(v.y-w.y)+
                    (v.z-w.z)*(v.z-w.z));

                std::printf("%d,%d,%d,%d,%d,%d,%d,%.9g,%.9g\n",
                    t,i,j,
                    dbnet::authoritativeStateDigest(a->game.state)==
                    dbnet::authoritativeStateDigest(b->game.state),
                    sameEnemyRuntime(a->game,b->game),
                    a->events==b->events,
                    sameEngineCheckpoint(*a,*b),
                    dp,dv);
            }
        }
    }
}
